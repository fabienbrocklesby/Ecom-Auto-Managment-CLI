import { describe, expect, it } from "vitest";
import { buildProductQuery, type ProductSelectionOptions } from "../src/commands/product-selection.js";

const baseOptions: ProductSelectionOptions = {
  limit: "250",
  pageSize: "100",
  timezone: "Pacific/Auckland",
};

describe("buildProductQuery", () => {
  it("builds a timezone-aware added-today Shopify query", () => {
    const query = buildProductQuery(
      { ...baseOptions, addedToday: true },
      new Date("2026-05-08T02:00:00.000Z"),
    );

    expect(query).toBe("created_at:>='2026-05-07T12:00:00.000Z' created_at:<'2026-05-08T12:00:00.000Z'");
  });

  it("combines explicit Shopify search with created-at filters", () => {
    const query = buildProductQuery({
      ...baseOptions,
      query: "status:active vendor:Acme",
      addedSince: "2026-05-08",
    });

    expect(query).toBe("status:active vendor:Acme created_at:>='2026-05-07T12:00:00.000Z'");
  });
});
