import { describe, expect, it } from "vitest";
import { buildImageCleanupPlan, metadataImageDecisions, type ImageCleanupDecision } from "../src/images/plan.js";
import type { ShopifyProduct } from "../src/shopify/types.js";

const product: ShopifyProduct = {
  id: "gid://shopify/Product/1",
  title: "Universal Ute Tie Down",
  handle: "universal-ute-tie-down",
  status: "ACTIVE",
  vendor: "Acme",
  productType: "",
  tags: [],
  createdAt: "2026-05-07T00:00:00Z",
  updatedAt: "2026-05-07T00:00:00Z",
  description: "",
  totalInventory: 1,
  variants: [],
  media: [
    {
      id: "gid://shopify/MediaImage/1",
      alt: "clean product photo",
      mediaContentType: "IMAGE",
      preview: { image: { url: "https://example.com/clean.webp", altText: "", width: 1000, height: 1000 } },
    },
    {
      id: "gid://shopify/MediaImage/2",
      alt: "AliExpress wholesale China factory five star graphic",
      mediaContentType: "IMAGE",
      preview: { image: { url: "https://example.com/aliexpress.webp", altText: "", width: 1000, height: 1000 } },
    },
  ],
  priceRangeV2: null,
};

describe("image cleanup planning", () => {
  it("flags supplier-like metadata conservatively", () => {
    const decisions = metadataImageDecisions([product]);

    expect(decisions).toHaveLength(2);
    expect(decisions.find((decision) => decision.mediaId.endsWith("/2"))?.verdict).toBe("review");
    expect(decisions.find((decision) => decision.mediaId.endsWith("/1"))?.verdict).toBe("keep");
  });

  it("protects the minimum number of images per product", () => {
    const raw: ImageCleanupDecision[] = product.media.map((media, index) => ({
      productId: product.id,
      handle: product.handle,
      title: product.title,
      mediaId: media.id,
      url: media.preview?.image?.url ?? "",
      alt: media.alt,
      width: media.preview?.image?.width ?? null,
      height: media.preview?.image?.height ?? null,
      remove: true,
      confidence: index === 0 ? 0.92 : 0.91,
      verdict: "remove",
      reason: "Supplier-looking marketplace graphic.",
      signals: ["marketplace clutter"],
    }));

    const plan = buildImageCleanupPlan([product], "test", "test-model", raw, {
      threshold: 0.75,
      minImagesToKeep: 1,
      includeKept: true,
    });

    expect(plan.decisions.filter((decision) => decision.remove)).toHaveLength(1);
    expect(plan.decisions.filter((decision) => decision.verdict === "review")).toHaveLength(1);
  });
});
