import { describe, expect, it } from "vitest";
import { fallbackDescriptionDecisions, professionalDescriptionHtml } from "../src/descriptions/plan.js";
import type { ShopifyProduct } from "../src/shopify/types.js";

const product = {
  id: "gid://shopify/Product/1",
  title: "135dB Truck Air Horn - 12/24V",
  handle: "air-horn",
  status: "ACTIVE",
  vendor: "Acme",
  productType: "",
  tags: [],
  createdAt: "2026-05-07T00:00:00Z",
  updatedAt: "2026-05-07T00:00:00Z",
  description:
    "SPECIFICATIONSBrand Name: NONEOrigin: Mainland China Material: ABS and Metal Color: Black Voltage: 12V/24V Package includes: 1 Truck Air Horn",
  totalInventory: 1,
  variants: [],
  media: [],
} satisfies ShopifyProduct;

describe("professionalDescriptionHtml", () => {
  it("builds Shopify-safe HTML and removes supplier filler", () => {
    const html = professionalDescriptionHtml(product);
    expect(html).toContain("<h3>Key Features</h3>");
    expect(html).toContain("12V/24V");
    expect(html).not.toContain("Mainland China");
    expect(html).not.toContain("Brand Name");
  });

  it("marks descriptions as changed", () => {
    const [decision] = fallbackDescriptionDecisions([product], "NZ local store");
    expect(decision.changed).toBe(true);
    expect(decision.newDescriptionHtml).toContain("<ul>");
  });
});
