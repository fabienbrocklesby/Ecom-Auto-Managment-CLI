import { describe, expect, it } from "vitest";
import { buildCandidateGroups } from "../src/dedupe/normalize.js";
import type { ShopifyProduct } from "../src/shopify/types.js";

const base = {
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
} satisfies Partial<ShopifyProduct>;

describe("buildCandidateGroups", () => {
  it("groups exact normalized titles", () => {
    const groups = buildCandidateGroups([
      { ...base, id: "gid://shopify/Product/1", title: "Universal Truck Tailgate Ladder", handle: "ladder" },
      { ...base, id: "gid://shopify/Product/2", title: "Truck Universal Tailgate Ladder", handle: "ladder-1" },
      { ...base, id: "gid://shopify/Product/3", title: "Tow Bar Lock", handle: "lock" },
    ] as ShopifyProduct[]);

    expect(groups.some((group) => group.products.map((product) => product.id).includes("gid://shopify/Product/2"))).toBe(true);
  });
});
