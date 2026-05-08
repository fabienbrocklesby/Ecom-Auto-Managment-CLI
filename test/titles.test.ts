import { describe, expect, it } from "vitest";
import { fallbackTitleDecisions, professionalTitle } from "../src/titles/plan.js";
import type { ShopifyProduct } from "../src/shopify/types.js";

const product = {
  id: "gid://shopify/Product/1",
  title: "Truck 135db Loud Air Horn 12/24V SuperLoud Trumpet Air Horn with Electric Valve Flat for Auto Vehicle Trucks",
  handle: "air-horn",
  status: "ACTIVE",
  vendor: "Acme",
  productType: "",
  tags: [],
  createdAt: "2026-05-07T00:00:00Z",
  updatedAt: "2026-05-07T00:00:00Z",
  description: "",
  totalInventory: 1,
  variants: [],
  media: [],
} satisfies ShopifyProduct;

describe("professionalTitle", () => {
  it("rewrites supplier titles into retail-ready titles", () => {
    expect(professionalTitle(product)).toBe("135dB Truck Air Horn - 12/24V");
  });

  it("leaves already professional titles alone", () => {
    expect(professionalTitle({ ...product, title: "Heavy Duty Cargo Net - 72 x 57in" })).toBe(
      "Heavy Duty Cargo Net - 72 x 57in",
    );
  });

  it("marks changed fallback decisions", () => {
    const [decision] = fallbackTitleDecisions([product], "NZ local store");
    expect(decision.changed).toBe(true);
    expect(decision.newTitle.length).toBeLessThanOrEqual(78);
  });
});
