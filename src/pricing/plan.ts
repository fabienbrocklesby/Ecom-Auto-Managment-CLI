import { z } from "zod";
import type { ProductVariant, ShopifyProduct } from "../shopify/types.js";

export interface VariantPriceDecision {
  productId: string;
  productTitle: string;
  variantId: string;
  variantTitle: string;
  sku: string | null;
  unitCost: number | null;
  currentPrice: string | null;
  currentCompareAtPrice: string | null;
  newPrice: string;
  newCompareAtPrice: string | null;
  targetMargin: number;
  estimatedGrossMargin: number;
  estimatedGrossProfit: number;
  changed: boolean;
  confidence: number;
  reason: string;
}

export interface PricingPlan {
  generatedAt: string;
  source: string;
  productCount: number;
  variantCount: number;
  dryRun: boolean;
  strategy: PricingStrategy;
  decisions: VariantPriceDecision[];
}

export interface PricingStrategy {
  currency: string;
  paymentFeeRate: number;
  paymentFixedFee: number;
  useCompareAtPrices: boolean;
  compareAtShare: number;
  minConfidence: number;
}

export const pricingPlanSchema = z.object({
  generatedAt: z.string(),
  source: z.string(),
  productCount: z.number(),
  variantCount: z.number(),
  dryRun: z.boolean(),
  strategy: z.object({
    currency: z.string(),
    paymentFeeRate: z.number(),
    paymentFixedFee: z.number(),
    useCompareAtPrices: z.boolean(),
    compareAtShare: z.number(),
    minConfidence: z.number(),
  }),
  decisions: z.array(z.object({
    productId: z.string(),
    productTitle: z.string(),
    variantId: z.string(),
    variantTitle: z.string(),
    sku: z.string().nullable(),
    unitCost: z.number().nullable(),
    currentPrice: z.string().nullable(),
    currentCompareAtPrice: z.string().nullable(),
    newPrice: z.string(),
    newCompareAtPrice: z.string().nullable(),
    targetMargin: z.number(),
    estimatedGrossMargin: z.number(),
    estimatedGrossProfit: z.number(),
    changed: z.boolean(),
    confidence: z.number(),
    reason: z.string(),
  })),
}) satisfies z.ZodType<PricingPlan>;

const DEFAULT_STRATEGY: PricingStrategy = {
  currency: "NZD",
  paymentFeeRate: 0.035,
  paymentFixedFee: 0.3,
  useCompareAtPrices: true,
  compareAtShare: 0.24,
  minConfidence: 0.82,
};

export function buildPricingDecisions(products: ShopifyProduct[], strategy: Partial<PricingStrategy> = {}): VariantPriceDecision[] {
  const resolvedStrategy = { ...DEFAULT_STRATEGY, ...strategy };
  return products.flatMap((product) =>
    product.variants.map((variant) => priceVariant(product, variant, resolvedStrategy)),
  );
}

export function defaultPricingStrategy(overrides: Partial<PricingStrategy> = {}): PricingStrategy {
  return { ...DEFAULT_STRATEGY, ...overrides };
}

function priceVariant(product: ShopifyProduct, variant: ProductVariant, strategy: PricingStrategy): VariantPriceDecision {
  const unitCost = parseMoney(variant.inventoryItem?.unitCost?.amount);
  if (unitCost === null || unitCost <= 0) {
    return {
      productId: product.id,
      productTitle: product.title,
      variantId: variant.id,
      variantTitle: variant.title,
      sku: variant.sku,
      unitCost,
      currentPrice: variant.price,
      currentCompareAtPrice: variant.compareAtPrice,
      newPrice: variant.price ?? "0.00",
      newCompareAtPrice: variant.compareAtPrice,
      targetMargin: 0,
      estimatedGrossMargin: 0,
      estimatedGrossProfit: 0,
      changed: false,
      confidence: 0.2,
      reason: "Skipped: Shopify unit cost is missing, so a safe margin price cannot be calculated.",
    };
  }

  const targetMargin = targetMarginFor(product, unitCost);
  const buffer = fulfillmentBuffer(unitCost);
  const minGrossProfit = minimumGrossProfit(unitCost);
  const costFloor = (unitCost + buffer + strategy.paymentFixedFee) / (1 - targetMargin - strategy.paymentFeeRate);
  const profitFloor = unitCost + buffer + minGrossProfit;
  const rawPrice = Math.max(costFloor, profitFloor);
  const newPriceNumber = charmRound(rawPrice);
  const newCompareAtPrice = compareAtPriceFor(product, variant, newPriceNumber, strategy);
  const estimatedGrossProfit = newPriceNumber - unitCost - buffer - strategy.paymentFixedFee - newPriceNumber * strategy.paymentFeeRate;
  const estimatedGrossMargin = estimatedGrossProfit / newPriceNumber;
  const newPrice = formatMoney(newPriceNumber);
  const currentPrice = formatNullableMoney(variant.price);
  const currentCompareAtPrice = formatNullableMoney(variant.compareAtPrice);
  const changed = currentPrice !== newPrice || currentCompareAtPrice !== newCompareAtPrice;

  return {
    productId: product.id,
    productTitle: product.title,
    variantId: variant.id,
    variantTitle: variant.title,
    sku: variant.sku,
    unitCost,
    currentPrice,
    currentCompareAtPrice,
    newPrice,
    newCompareAtPrice,
    targetMargin,
    estimatedGrossMargin,
    estimatedGrossProfit,
    changed,
    confidence: 0.9,
    reason: [
      `Cost ${formatMoney(unitCost)} + ${formatMoney(buffer)} operating buffer`,
      `${Math.round(targetMargin * 100)}% target margin`,
      `rounded to ${newPrice}`,
      newCompareAtPrice ? `compare-at anchor ${newCompareAtPrice}` : "no compare-at anchor",
    ].join("; "),
  };
}

function targetMarginFor(product: ShopifyProduct, unitCost: number): number {
  let margin =
    unitCost < 10 ? 0.64 :
    unitCost < 25 ? 0.6 :
    unitCost < 60 ? 0.56 :
    unitCost < 120 ? 0.52 :
    unitCost < 250 ? 0.48 :
    unitCost < 500 ? 0.42 :
    unitCost < 1000 ? 0.36 :
    unitCost < 5000 ? 0.3 :
    0.24;
  const text = productText(product);
  if (/recovery|tow|hook|traction|lock|security|anchor/.test(text)) margin += 0.02;
  if (/light|strobe|marker|tail light|horn/.test(text)) margin += 0.01;
  if (/cover|tonneau|canopy|camper|bed extender/.test(text)) margin -= 0.02;
  if (/tape|sticker|mat|repair kit|tester|sensor|plug|cable/.test(text)) margin -= 0.03;
  return clamp(margin, unitCost >= 1000 ? 0.2 : 0.43, 0.67);
}

function fulfillmentBuffer(unitCost: number): number {
  if (unitCost < 15) return 4.95;
  if (unitCost < 50) return 6.95;
  if (unitCost < 120) return 9.95;
  if (unitCost < 500) return 14.95;
  if (unitCost < 1000) return 24.95;
  return Math.min(499, Math.max(49, unitCost * 0.025));
}

function minimumGrossProfit(unitCost: number): number {
  if (unitCost < 10) return 11;
  if (unitCost < 25) return 18;
  if (unitCost < 60) return 28;
  if (unitCost < 120) return 45;
  if (unitCost < 250) return 75;
  if (unitCost < 500) return 120;
  if (unitCost < 1000) return 180;
  if (unitCost < 5000) return Math.max(250, unitCost * 0.18);
  return Math.max(750, unitCost * 0.12);
}

function charmRound(rawPrice: number): number {
  const ladders = [
    14.99, 17.99, 19.99, 24.99, 29.99, 34.99, 39.99, 44.99, 49.99, 54.99, 59.99, 69.99, 79.99,
    89, 99, 109, 119, 129, 139, 149, 159, 169, 179, 199, 219, 229, 249, 269, 279, 299, 329, 349,
    379, 399, 429, 449, 479, 499, 549, 599, 649, 699, 749, 799, 899, 999,
  ];
  const ladderPrice = ladders.find((price) => price >= rawPrice);
  if (ladderPrice) return ladderPrice;
  return Math.ceil(rawPrice / 100) * 100 - 1;
}

function compareAtPriceFor(
  product: ShopifyProduct,
  variant: ProductVariant,
  price: number,
  strategy: PricingStrategy,
): string | null {
  if (!strategy.useCompareAtPrices || price < 35) return null;
  if (price >= 800) return null;
  const text = `${productText(product)} ${variant.title}`.toLowerCase();
  if (/tester|sensor|repair kit|fuel|plug|cable|rc truck|simulation/.test(text)) return null;
  const saleWeighted = /light|cover|tonneau|recovery|tow|cargo|strap|reflect|step|ladder/.test(text);
  const threshold = Math.min(0.46, strategy.compareAtShare + (saleWeighted ? 0.14 : 0));
  const selected = stableScore(`${product.id}:${variant.id}`) < threshold;
  if (!selected) return null;
  const multiplier = price < 80 ? 1.22 : price < 180 ? 1.2 : 1.16;
  const compareAt = charmRound(price * multiplier);
  return compareAt > price ? formatMoney(compareAt) : formatMoney(price + 10);
}

function productText(product: ShopifyProduct): string {
  return `${product.title} ${product.productType ?? ""} ${product.tags.join(" ")}`.toLowerCase();
}

function stableScore(value: string): number {
  let hash = 0;
  for (const char of value) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % 1000) / 1000;
}

function parseMoney(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatNullableMoney(value: string | null | undefined): string | null {
  const parsed = parseMoney(value);
  return parsed === null ? null : formatMoney(parsed);
}

function formatMoney(value: number): string {
  return value.toFixed(2);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
