import OpenAI from "openai";
import { runChunkedWithRetry } from "../openai/retry.js";
import type { ShopifyProduct } from "../shopify/types.js";
import type { DescriptionDecision } from "./plan.js";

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
          id: { type: "string" },
          handle: { type: "string" },
          title: { type: "string" },
          currentDescription: { type: "string" },
          newDescriptionHtml: { type: "string" },
          changed: { type: "boolean" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          reason: { type: "string" },
        },
        required: ["id", "handle", "title", "currentDescription", "newDescriptionHtml", "changed", "confidence", "reason"],
      },
    },
  },
  required: ["decisions"],
} as const;

export async function aiDescriptionDecisions(
  products: ShopifyProduct[],
  model: string,
  vibe: string,
): Promise<DescriptionDecision[]> {
  if (products.length === 0) return [];

  const client = new OpenAI();
  return runChunkedWithRetry({
    items: products,
    initialChunkSize: 8,
    minChunkSize: 2,
    runChunk: async (chunk) => {
    const response = await client.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You rewrite Shopify product descriptions for a professional local ecommerce store selling vehicle, trailer, lighting, recovery, and workshop accessories. Output clean Shopify-safe HTML only. Remove marketplace filler, supplier notes, store-follow requests, and unverifiable claims. Preserve useful factual specs from the source. Do not invent certifications, compliance, fitment, warranty, or safety claims.",
        },
        {
          role: "user",
          content: JSON.stringify({
            vibe,
            structure: [
              "Short paragraph explaining what it is and why it is useful",
              "Key Features h3 with 3-5 bullets",
              "Specifications h3 with factual bullets",
              "Good for paragraph where helpful",
              "One fitment/check-before-ordering note",
            ],
            products: chunk.map((product) => ({
              id: product.id,
              handle: product.handle,
              title: product.title,
              productType: product.productType,
              tags: product.tags,
              currentDescription: (product.description ?? "").slice(0, 1800),
              variants: product.variants.slice(0, 10).map((variant) => ({
                title: variant.title,
                price: variant.price,
                selectedOptions: variant.selectedOptions,
              })),
            })),
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "shopify_catalog_description_plan",
          schema,
          strict: true,
        },
      },
    });

      return (JSON.parse(response.output_text) as { decisions: DescriptionDecision[] }).decisions;
    },
  });
}
