import OpenAI from "openai";
import { runChunkedWithRetry } from "../openai/retry.js";
import type { ShopifyProduct } from "../shopify/types.js";
import type { TitleDecision } from "./plan.js";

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
          currentTitle: { type: "string" },
          newTitle: { type: "string" },
          changed: { type: "boolean" },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          reason: { type: "string" },
        },
        required: ["id", "handle", "currentTitle", "newTitle", "changed", "confidence", "reason"],
      },
    },
  },
  required: ["decisions"],
} as const;

export async function aiTitleDecisions(products: ShopifyProduct[], model: string, vibe: string): Promise<TitleDecision[]> {
  if (products.length === 0) return [];

  const client = new OpenAI();
  return runChunkedWithRetry({
    items: products,
    initialChunkSize: 20,
    minChunkSize: 4,
    runChunk: async (chunk) => {
    const response = await client.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You rewrite Shopify product titles for a professional local ecommerce store selling vehicle, trailer, lighting, recovery, and workshop accessories. Titles must be concise, trustworthy, and retail-ready. Remove marketplace and supplier spam. Preserve useful specs like size, voltage, pack quantity, load rating, vehicle fitment, and material. Prefer local retail language where natural. Return unchanged titles when they are already good.",
        },
        {
          role: "user",
          content: JSON.stringify({
            vibe,
            constraints: {
              maxCharacters: 78,
              noSupplierCopy: true,
              noKeywordStuffing: true,
              noInventedClaims: true,
            },
            products: chunk.map((product) => ({
              id: product.id,
              handle: product.handle,
              title: product.title,
              productType: product.productType,
              tags: product.tags,
              description: (product.description ?? "").slice(0, 900),
              variants: product.variants.slice(0, 8).map((variant) => ({
                title: variant.title,
                selectedOptions: variant.selectedOptions,
              })),
            })),
          }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "shopify_catalog_title_plan",
          schema,
          strict: true,
        },
      },
    });

      return (JSON.parse(response.output_text) as { decisions: TitleDecision[] }).decisions;
    },
  });
}
