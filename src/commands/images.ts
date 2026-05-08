import { Command } from "commander";
import { loadEnv } from "../config/env.js";
import { aiImageCleanupDecisions } from "../images/ai.js";
import { buildImageCleanupPlan, imageCleanupPlanSchema, metadataImageDecisions, type ImageCleanupPlan } from "../images/plan.js";
import { readProductsFromBulkJsonl } from "../shopify/jsonl.js";
import { DirectShopifyClient } from "../shopify/direct-client.js";
import type { ShopifyProduct } from "../shopify/types.js";
import { readJsonPlan, requireConfirmation, writeJsonPlan } from "./plan-io.js";
import { addProductSelectionOptions, loadProductsForCommand, type ProductSelectionOptions } from "./product-selection.js";

interface AnalyzeOptions {
  input: string;
  out: string;
  model: string;
  ai?: boolean;
  strictAi?: boolean;
  threshold: string;
  minImagesToKeep: string;
  includeKept?: boolean;
}

interface DeleteOptions {
  plan: string;
  confirmDelete?: boolean;
}

type CleanOptions = Omit<AnalyzeOptions, "input"> & ProductSelectionOptions & { confirmDelete?: boolean };

export function makeImagesCommand(): Command {
  const images = new Command("images").description("Review and remove supplier-looking product images.");

  images
    .command("analyze")
    .description("Build an AI vision image cleanup plan from a Shopify bulk JSONL export.")
    .requiredOption("--input <path>", "Shopify bulk JSONL export")
    .option("--out <path>", "Plan output path", "reports/image-cleanup-plan.json")
    .option("--model <model>", "OpenAI vision model for image judgement", "gpt-5.4-mini")
    .option("--no-ai", "Use metadata-only checks instead of image vision")
    .option("--strict-ai", "Fail instead of falling back to metadata checks if OpenAI is unavailable")
    .option("--threshold <number>", "Minimum confidence to remove an image", "0.75")
    .option("--min-images-to-keep <number>", "Minimum product images to leave in place", "1")
    .option("--include-kept", "Include clean/kept images in the plan for audit")
    .action(async (options: AnalyzeOptions) => {
      loadEnv();
      const products = await readProductsFromBulkJsonl(options.input);
      const plan = await buildPlan(products, options.input, options);
      await writeJsonPlan(options.out, plan);
      printImagePlanSummary(plan, options.out);
    });

  addProductSelectionOptions(
    images
      .command("clean")
      .description("Fetch products from Shopify, plan image cleanup, and optionally delete flagged media.")
      .option("--out <path>", "Plan output path", "reports/image-cleanup-plan.json")
      .option("--model <model>", "OpenAI vision model for image judgement", "gpt-5.4-mini")
      .option("--no-ai", "Use metadata-only checks instead of image vision")
      .option("--strict-ai", "Fail instead of falling back to metadata checks if OpenAI is unavailable")
      .option("--threshold <number>", "Minimum confidence to remove an image", "0.75")
      .option("--min-images-to-keep <number>", "Minimum product images to leave in place", "1")
      .option("--include-kept", "Include clean/kept images in the plan for audit")
      .option("--confirm-delete", "Delete images marked for removal in the generated plan"),
  ).action(async (options: CleanOptions) => {
    loadEnv();
    const { products, source } = await loadProductsForCommand(options);
    const plan = await buildPlan(products, source, options);
    await writeJsonPlan(options.out, plan);
    printImagePlanSummary(plan, options.out);

    if (options.confirmDelete) {
      await applyImagePlan(plan);
    } else {
      console.log("Dry run only. Add --confirm-delete to delete the planned product images.");
    }
  });

  images
    .command("delete")
    .description("Delete product media listed in an image cleanup plan using direct Shopify Admin API credentials.")
    .requiredOption("--plan <path>", "Image cleanup plan JSON")
    .option("--confirm-delete", "Required to perform Shopify media deletes")
    .action(async (options: DeleteOptions) => {
      requireConfirmation(options.confirmDelete, "Refusing to delete product images without --confirm-delete.");
      const plan = await readJsonPlan(options.plan, imageCleanupPlanSchema);
      await applyImagePlan(plan);
    });

  return images;
}

async function buildPlan(products: ShopifyProduct[], source: string, options: Omit<AnalyzeOptions, "input">): Promise<ImageCleanupPlan> {
  const threshold = Number(options.threshold);
  const minImagesToKeep = Math.max(0, Math.floor(Number(options.minImagesToKeep)));
  const useAi = options.ai !== false;
  let model = useAi ? options.model : "metadata-only";
  let decisions = metadataImageDecisions(products);

  if (useAi) {
    try {
      decisions = await aiImageCleanupDecisions(products, options.model);
    } catch (error) {
      if (options.strictAi) throw error;
      model = `metadata-fallback (${options.model} unavailable: ${(error as Error).message})`;
      console.warn(`OpenAI unavailable; using metadata-only image checks. ${(error as Error).message}`);
    }
  }

  return buildImageCleanupPlan(products, source, model, decisions, {
    threshold,
    minImagesToKeep,
    includeKept: options.includeKept,
  });
}

function printImagePlanSummary(plan: ImageCleanupPlan, out: string): void {
  const planned = plan.decisions.filter((decision) => decision.remove);
  const review = plan.decisions.filter((decision) => decision.verdict === "review" && !decision.remove);
  console.log(`Products: ${plan.productCount}`);
  console.log(`Images reviewed: ${plan.imageCount}`);
  console.log(`Images planned for deletion: ${planned.length}`);
  console.log(`Images needing review: ${review.length}`);
  console.log(`Wrote ${out}`);
}

async function applyImagePlan(plan: ImageCleanupPlan): Promise<void> {
  const byProduct = new Map<string, string[]>();
  for (const decision of plan.decisions.filter((item) => item.remove)) {
    const mediaIds = byProduct.get(decision.productId) ?? [];
    mediaIds.push(decision.mediaId);
    byProduct.set(decision.productId, mediaIds);
  }

  const client = new DirectShopifyClient();
  let updated = 0;
  let failed = 0;

  for (const [productId, mediaIds] of byProduct.entries()) {
    try {
      const result = await client.deleteProductMedia(productId, [...new Set(mediaIds)]);
      if (result.userErrors.length > 0) {
        failed += 1;
        console.error(`Failed ${productId}: ${result.userErrors.map((error) => error.message).join("; ")}`);
      } else {
        updated += 1;
        console.log(`Deleted ${result.deletedMediaIds.length} media item(s) from ${productId}`);
      }
    } catch (error) {
      failed += 1;
      console.error(`Failed ${productId}: ${(error as Error).message}`);
    }
  }

  console.log(`Image deletes complete: ${updated} products updated, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`Failed to delete images for ${failed} Shopify product${failed === 1 ? "" : "s"}.`);
  }
}
