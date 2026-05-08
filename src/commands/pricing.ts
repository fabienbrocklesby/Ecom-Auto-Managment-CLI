import { Command } from "commander";
import { loadEnv } from "../config/env.js";
import { buildPricingDecisions, defaultPricingStrategy, pricingPlanSchema, type PricingPlan } from "../pricing/plan.js";
import { DirectShopifyClient } from "../shopify/direct-client.js";
import { readProductsFromBulkJsonl } from "../shopify/jsonl.js";
import type { ShopifyProduct } from "../shopify/types.js";
import { readJsonPlan, requireConfirmation, writeJsonPlan } from "./plan-io.js";
import { addProductSelectionOptions, loadProductsForCommand, type ProductSelectionOptions } from "./product-selection.js";

interface PlanOptions {
  input: string;
  out: string;
  includeUnchanged?: boolean;
  minConfidence: string;
  compareAt?: boolean;
  compareAtShare: string;
}

interface ApplyOptions {
  plan: string;
  confirmUpdate?: boolean;
}

type UpdateOptions = Omit<PlanOptions, "input"> & ProductSelectionOptions & { confirmUpdate?: boolean };

export function makePricingCommand(): Command {
  const pricing = new Command("pricing").description("Plan and apply cost-aware product pricing.");

  pricing
    .command("plan")
    .description("Build a variant pricing plan from a Shopify bulk JSONL export with inventory item unit costs.")
    .requiredOption("--input <path>", "Shopify bulk JSONL export including variants.inventoryItem.unitCost")
    .option("--out <path>", "Plan output path", "reports/pricing-plan.json")
    .option("--include-unchanged", "Include variants that are already at the calculated price")
    .option("--min-confidence <number>", "Minimum confidence to include price changes", "0.82")
    .option("--no-compare-at", "Do not set compare-at prices")
    .option("--compare-at-share <number>", "Deterministic base share of eligible variants to put on compare-at pricing", "0.24")
    .action(async (options: PlanOptions) => {
      loadEnv();
      const products = await readProductsFromBulkJsonl(options.input);
      const plan = buildPricingPlan(products, options.input, options);
      await writeJsonPlan(options.out, plan);
      printPricingPlanSummary(plan, options.out);
    });

  addProductSelectionOptions(
    pricing
      .command("update")
      .alias("reprice")
      .description("Fetch products from Shopify, plan cost-aware prices, and optionally apply them.")
      .option("--out <path>", "Plan output path", "reports/pricing-plan.json")
      .option("--include-unchanged", "Include variants that are already at the calculated price")
      .option("--min-confidence <number>", "Minimum confidence to include price changes", "0.82")
      .option("--no-compare-at", "Do not set compare-at prices")
      .option("--compare-at-share <number>", "Deterministic base share of eligible variants to put on compare-at pricing", "0.24")
      .option("--confirm-update", "Apply the generated price changes to Shopify"),
  ).action(async (options: UpdateOptions) => {
    loadEnv();
    const { products, source } = await loadProductsForCommand(options);
    const plan = buildPricingPlan(products, source, options);
    await writeJsonPlan(options.out, plan);
    printPricingPlanSummary(plan, options.out);

    if (options.confirmUpdate) {
      await applyPricingPlan(plan);
    } else {
      console.log("Dry run only. Add --confirm-update to apply these price changes.");
    }
  });

  pricing
    .command("apply")
    .description("Apply changed variant prices from a pricing plan using direct Shopify Admin API credentials.")
    .requiredOption("--plan <path>", "Pricing plan JSON")
    .option("--confirm-update", "Required to perform Shopify price updates")
    .action(async (options: ApplyOptions) => {
      requireConfirmation(options.confirmUpdate, "Refusing to update Shopify prices without --confirm-update.");
      const plan = await readJsonPlan(options.plan, pricingPlanSchema);
      await applyPricingPlan(plan);
    });

  return pricing;
}

function buildPricingPlan(products: ShopifyProduct[], source: string, options: Omit<PlanOptions, "input">): PricingPlan {
  const strategy = defaultPricingStrategy({
    useCompareAtPrices: options.compareAt !== false,
    compareAtShare: Number(options.compareAtShare),
    minConfidence: Number(options.minConfidence),
  });
  const decisions = buildPricingDecisions(products, strategy);
  const filtered = decisions.filter((decision) =>
    options.includeUnchanged ? decision.confidence >= strategy.minConfidence : decision.changed && decision.confidence >= strategy.minConfidence,
  );

  return {
    generatedAt: new Date().toISOString(),
    source,
    productCount: products.length,
    variantCount: products.reduce((count, product) => count + product.variants.length, 0),
    dryRun: true,
    strategy,
    decisions: filtered,
  };
}

function printPricingPlanSummary(plan: PricingPlan, out: string): void {
  console.log(`Products: ${plan.productCount}`);
  console.log(`Variants: ${plan.variantCount}`);
  console.log(`Price changes planned: ${plan.decisions.filter((decision) => decision.changed).length}`);
  console.log(`Wrote ${out}`);
}

async function applyPricingPlan(plan: PricingPlan): Promise<void> {
  const updatesByProduct = new Map<string, PricingPlan["decisions"]>();
  for (const decision of plan.decisions.filter((item) => item.changed)) {
    updatesByProduct.set(decision.productId, [...(updatesByProduct.get(decision.productId) ?? []), decision]);
  }
  const client = new DirectShopifyClient();
  let updated = 0;
  let failed = 0;

  for (const [productId, updates] of updatesByProduct) {
    try {
      const result = await client.updateProductVariantPrices(
        productId,
        updates.map((update) => ({
          id: update.variantId,
          price: update.newPrice,
          compareAtPrice: update.newCompareAtPrice,
        })),
      );
      if (result.userErrors.length > 0) {
        failed += 1;
        console.error(`Failed ${productId}: ${result.userErrors.map((error) => error.message).join("; ")}`);
      } else {
        updated += 1;
        console.log(`Updated ${productId}: ${updates.length} variant prices`);
      }
    } catch (error) {
      failed += 1;
      console.error(`Failed ${productId}: ${(error as Error).message}`);
    }
  }

  console.log(`Price updates complete: ${updated} products updated, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`Failed to update prices for ${failed} Shopify product${failed === 1 ? "" : "s"}.`);
  }
}
