import { describe, expect, it } from "vitest";
import { readProductsFromBulkJsonl } from "../src/shopify/jsonl.js";

describe("readProductsFromBulkJsonl", () => {
  it("groups product child rows", async () => {
    const products = await readProductsFromBulkJsonl("fixtures/bulk-sample.jsonl");
    expect(products).toHaveLength(2);
    expect(products[0].variants).toHaveLength(1);
    expect(products[0].media).toHaveLength(1);
    expect(products[1].title).toContain("Widget");
  });
});
