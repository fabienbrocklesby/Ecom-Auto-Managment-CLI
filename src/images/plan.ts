import { z } from "zod";
import type { ShopifyProduct } from "../shopify/types.js";

export interface ImageCleanupDecision {
  productId: string;
  handle: string;
  title: string;
  mediaId: string;
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  remove: boolean;
  confidence: number;
  verdict: "keep" | "remove" | "review";
  reason: string;
  signals: string[];
}

export interface ImageCleanupPlan {
  generatedAt: string;
  source: string;
  productCount: number;
  imageCount: number;
  model: string;
  threshold: number;
  minImagesToKeep: number;
  dryRun: true;
  decisions: ImageCleanupDecision[];
}

export interface ImageCleanupPlanOptions {
  threshold: number;
  minImagesToKeep: number;
  includeKept?: boolean;
}

export const imageCleanupPlanSchema = z.object({
  generatedAt: z.string(),
  source: z.string(),
  productCount: z.number(),
  imageCount: z.number(),
  model: z.string(),
  threshold: z.number(),
  minImagesToKeep: z.number(),
  dryRun: z.literal(true),
  decisions: z.array(z.object({
    productId: z.string(),
    handle: z.string(),
    title: z.string(),
    mediaId: z.string(),
    url: z.string(),
    alt: z.string().nullable(),
    width: z.number().nullable(),
    height: z.number().nullable(),
    remove: z.boolean(),
    confidence: z.number(),
    verdict: z.enum(["keep", "remove", "review"]),
    reason: z.string(),
    signals: z.array(z.string()),
  })),
}) satisfies z.ZodType<ImageCleanupPlan>;

export function metadataImageDecisions(products: ShopifyProduct[]): ImageCleanupDecision[] {
  return products.flatMap((product) =>
    product.media
      .filter((media) => media.mediaContentType === "IMAGE" && media.preview?.image?.url)
      .map((media) => {
        const image = media.preview?.image;
        const text = `${media.alt ?? ""} ${image?.altText ?? ""} ${image?.url ?? ""}`.toLowerCase();
        const signals = supplierMetadataSignals(text);
        const confidence = signals.length >= 2 ? 0.74 : signals.length === 1 ? 0.58 : 0.2;
        const remove = confidence >= 0.75;

        return {
          productId: product.id,
          handle: product.handle,
          title: product.title,
          mediaId: media.id,
          url: image?.url ?? "",
          alt: media.alt ?? image?.altText ?? null,
          width: image?.width ?? null,
          height: image?.height ?? null,
          remove,
          confidence,
          verdict: remove ? "remove" : signals.length > 0 ? "review" : "keep",
          reason:
            signals.length > 0
              ? `Metadata contains supplier-like signals: ${signals.join(", ")}.`
              : "No supplier-like visual metadata was found. Use AI vision for real image judgement.",
          signals,
        } satisfies ImageCleanupDecision;
      }),
  );
}

export function filterImageCleanupDecisions(
  products: ShopifyProduct[],
  decisions: ImageCleanupDecision[],
  options: ImageCleanupPlanOptions,
): ImageCleanupDecision[] {
  const byProduct = new Map(products.map((product) => [product.id, product]));
  const validDecisions = decisions.filter((decision) => byProduct.has(decision.productId));
  const finalDecisions: ImageCleanupDecision[] = [];

  for (const product of products) {
    const productDecisions = validDecisions.filter((decision) => decision.productId === product.id);
    const imageCount = product.media.filter((media) => media.mediaContentType === "IMAGE").length;
    const removable = productDecisions
      .filter((decision) => decision.remove && decision.confidence >= options.threshold)
      .sort((a, b) => b.confidence - a.confidence || a.mediaId.localeCompare(b.mediaId));
    const maxRemovals = Math.max(0, imageCount - options.minImagesToKeep);
    const removeIds = new Set(removable.slice(0, maxRemovals).map((decision) => decision.mediaId));

    for (const decision of productDecisions) {
      const remove = removeIds.has(decision.mediaId);
      const protectedByMinimum = decision.remove && decision.confidence >= options.threshold && !remove;
      const normalized = {
        ...decision,
        remove,
        verdict: remove ? "remove" : protectedByMinimum ? "review" : decision.verdict === "remove" ? "review" : decision.verdict,
        reason: protectedByMinimum
          ? `${decision.reason} Kept because --min-images-to-keep would otherwise be breached.`
          : decision.reason,
      } satisfies ImageCleanupDecision;

      if (options.includeKept || normalized.remove || normalized.verdict === "review") {
        finalDecisions.push(normalized);
      }
    }
  }

  return finalDecisions;
}

export function buildImageCleanupPlan(
  products: ShopifyProduct[],
  source: string,
  model: string,
  rawDecisions: ImageCleanupDecision[],
  options: ImageCleanupPlanOptions,
): ImageCleanupPlan {
  const decisions = filterImageCleanupDecisions(products, rawDecisions, options);
  return {
    generatedAt: new Date().toISOString(),
    source,
    productCount: products.length,
    imageCount: products.reduce((count, product) => count + product.media.filter((media) => media.mediaContentType === "IMAGE").length, 0),
    model,
    threshold: options.threshold,
    minImagesToKeep: options.minImagesToKeep,
    dryRun: true,
    decisions,
  };
}

function supplierMetadataSignals(text: string): string[] {
  const signals: string[] = [];
  if (/\baliexpress\b|\balibaba\b|\b1688\b|\btaobao\b|\btemu\b/.test(text)) signals.push("supplier marketplace reference");
  if (/\bdropship|\bdrop ship|\bdrop-shipping\b/.test(text)) signals.push("dropshipping reference");
  if (/\bchina\b|\bcn\b/.test(text)) signals.push("China/CN reference");
  if (/\bwholesale\b|\bfactory\b|\boem\b|\bodm\b/.test(text)) signals.push("wholesale/factory wording");
  if (/\bsize chart\b|\bdear customer\b|\bfeedback\b|\bfive star\b/.test(text)) signals.push("marketplace graphic wording");
  return signals;
}
