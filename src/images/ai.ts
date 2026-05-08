import OpenAI from "openai";
import { runChunkedWithRetry } from "../openai/retry.js";
import type { ShopifyProduct } from "../shopify/types.js";
import type { ImageCleanupDecision } from "./plan.js";

interface ImageReviewItem {
  productId: string;
  handle: string;
  title: string;
  mediaId: string;
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
}

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    decisions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          mediaId: { type: "string" },
          remove: { type: "boolean" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          verdict: { type: "string", enum: ["keep", "remove", "review"] },
          reason: { type: "string" },
          signals: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["mediaId", "remove", "confidence", "verdict", "reason", "signals"],
      },
    },
  },
  required: ["decisions"],
} as const;

export async function aiImageCleanupDecisions(products: ShopifyProduct[], model: string): Promise<ImageCleanupDecision[]> {
  const images = products.flatMap(productImagesForReview);
  if (images.length === 0) return [];

  const client = new OpenAI();
  return runChunkedWithRetry({
    items: images,
    initialChunkSize: 8,
    minChunkSize: 2,
    runChunk: async (chunk) => {
      const response = await client.responses.create({
        model,
        input: [
          {
            role: "system",
            content:
              "You are reviewing Shopify product gallery images for a professional local ecommerce store selling vehicle, trailer, lighting, recovery, and workshop accessories. Identify images that make a listing look like a low-trust supplier import, marketplace listing, or dropshipping catalog page. Remove only images with strong visual evidence. Keep normal product photos, clean closeups, installed photos, dimension diagrams, plain lifestyle photos, and useful specification diagrams unless they contain supplier marketplace branding or low-trust marketplace clutter. Treat uncertainty as review/keep, not remove.",
          },
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: JSON.stringify({
                  criteria: {
                    removeSignals: [
                      "AliExpress, Alibaba, Temu, Taobao, 1688, China supplier, factory, or wholesale branding",
                      "collage graphics that look like marketplace ads rather than retail product media",
                      "badges such as hot sale, free shipping, buyer protection, five stars, seller promises, app screenshots",
                      "watermarks, supplier logos, Chinese marketplace UI, or shipping/warehouse claims",
                      "messy translated text overlays or promotional banners that reduce NZ retail trust",
                    ],
                    keepSignals: [
                      "clean product-on-white images",
                      "real installed or in-use product photos",
                      "unbranded dimension/specification diagrams that help buyers",
                      "manufacturer-looking studio photos without marketplace clutter",
                    ],
                    confidenceRule:
                      "Use remove=true only at confidence >= 0.75. If useful retail value and supplier-like signals are both present, use verdict review unless the supplier signal is dominant.",
                  },
                  images: chunk.map(({ url: _url, ...image }) => image),
                }),
              },
              ...chunk.flatMap((image) => [
                {
                  type: "input_text" as const,
                  text: `Review mediaId ${image.mediaId} for product "${image.title}" (${image.handle}).`,
                },
                {
                  type: "input_image" as const,
                  image_url: image.url,
                  detail: "low" as const,
                },
              ]),
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "shopify_catalog_image_cleanup_plan",
            schema,
            strict: true,
          },
        },
      });

      const decisions = (JSON.parse(response.output_text) as { decisions: Array<Omit<ImageCleanupDecision, "productId" | "handle" | "title" | "url" | "alt" | "width" | "height">> })
        .decisions;
      const byMediaId = new Map(chunk.map((image) => [image.mediaId, image]));

      return decisions.flatMap((decision) => {
        const image = byMediaId.get(decision.mediaId);
        if (!image) return [];
        return [{
          ...decision,
          remove: decision.remove && decision.confidence >= 0.75,
          productId: image.productId,
          handle: image.handle,
          title: image.title,
          url: image.url,
          alt: image.alt,
          width: image.width,
          height: image.height,
        }];
      });
    },
  });
}

function productImagesForReview(product: ShopifyProduct): ImageReviewItem[] {
  return product.media
    .filter((media) => media.mediaContentType === "IMAGE" && media.preview?.image?.url)
    .map((media) => {
      const image = media.preview?.image;
      return {
        productId: product.id,
        handle: product.handle,
        title: product.title,
        mediaId: media.id,
        url: image?.url ?? "",
        alt: media.alt ?? image?.altText ?? null,
        width: image?.width ?? null,
        height: image?.height ?? null,
      };
    });
}
