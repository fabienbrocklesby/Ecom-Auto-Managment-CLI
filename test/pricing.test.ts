import { describe, expect, it } from "vitest";
import { buildPricingDecisions } from "../src/pricing/plan.js";
import type { ShopifyProduct } from "../src/shopify/types.js";

const product = {
  id: "gid://shopify/Product/1",
  title: "Heavy Duty Tow Rope",
  handle: "tow-rope",
  status: "ACTIVE",
  vendor: "Acme",
  productType: "Recovery",
  tags: ["recovery", "tow"],
  createdAt: "2026-05-07T00:00:00Z",
  updatedAt: "2026-05-07T00:00:00Z",
  description: null,
  totalInventory: 10,
  variants: [
    {
      id: "gid://shopify/ProductVariant/1",
      title: "5m",
      sku: "ROPE-5",
      price: "29.00",
      compareAtPrice: null,
      inventoryItem: {
        id: "gid://shopify/InventoryItem/1",
        unitCost: { amount: "18.50", currencyCode: "NZD" },
      },
      inventoryQuantity: 10,
      selectedOptions: [{ name: "Length", value: "5m" }],
    },
  ],
  media: [],
} satisfies ShopifyProduct;

describe("buildPricingDecisions", () => {
  it("prices from unit cost with margin and clean money formatting", () => {
    const [decision] = buildPricingDecisions([product], { useCompareAtPrices: false });
    expect(decision.unitCost).toBe(18.5);
    expect(Number(decision.newPrice)).toBeGreaterThan(18.5);
    expect(decision.newPrice).toMatch(/^\d+\.\d{2}$/);
    expect(decision.newCompareAtPrice).toBeNull();
    expect(decision.estimatedGrossMargin).toBeGreaterThan(0.35);
  });

  it("skips variants without unit cost", () => {
    const withoutCost: ShopifyProduct = structuredClone(product);
    withoutCost.variants[0].inventoryItem = null;
    const [decision] = buildPricingDecisions([withoutCost]);
    expect(decision.changed).toBe(false);
    expect(decision.confidence).toBeLessThan(0.5);
  });
});
