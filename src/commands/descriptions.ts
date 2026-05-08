import { Command } from "commander";
import { loadEnv } from "../config/env.js";
import { aiDescriptionDecisions } from "../descriptions/ai.js";
import type { DescriptionPlan } from "../descriptions/plan.js";
import { descriptionPlanSchema, fallbackDescriptionDecisions } from "../descriptions/plan.js";
import { DirectShopifyClient } from "../shopify/direct-client.js";
import { readProductsFromBulkJsonl } from "../shopify/jsonl.js";
import type { ShopifyProduct } from "../shopify/types.js";
import { readJsonPlan, requireConfirmation, writeJsonPlan } from "./plan-io.js";
import { addProductSelectionOptions, loadProductsForCommand, type ProductSelectionOptions } from "./product-selection.js";

interface PlanOptions {
  input: string;
  out: string;
  model: string;
  vibe: string;
  ai?: boolean;
  strictAi?: boolean;
  includeUnchanged?: boolean;
  minConfidence: string;
}

interface ApplyOptions {
  plan: string;
  confirmUpdate?: boolean;
}

type RewriteOptions = Omit<PlanOptions, "input"> & ProductSelectionOptions & { confirmUpdate?: boolean };

export function makeDescriptionsCommand(): Command {
  const descriptions = new Command("descriptions").description("Generate and apply professional product descriptions.");

  descriptions
    .command("plan")
    .description("Build a description rewrite plan from a Shopify bulk JSONL export.")
    .requiredOption("--input <path>", "Shopify bulk JSONL export")
    .option("--out <path>", "Plan output path", "reports/description-plan.json")
    .option("--model <model>", "OpenAI model for description generation", "gpt-5.4-mini")
    .option("--vibe <vibe>", "Description style brief", "local vehicle accessories store: practical, clear, trustworthy")
    .option("--no-ai", "Use the built-in professional description fallback only")
    .option("--strict-ai", "Fail instead of falling back if OpenAI is unavailable")
    .option("--include-unchanged", "Include products that do not need description changes in the plan")
    .option("--min-confidence <number>", "Minimum confidence to include changed descriptions", "0.75")
    .action(async (options: PlanOptions) => {
      loadEnv();
      const products = await readProductsFromBulkJsonl(options.input);
      const plan = await buildDescriptionPlan(products, options.input, options);
      await writeJsonPlan(options.out, plan);
      printDescriptionPlanSummary(plan, options.out);
    });

  addProductSelectionOptions(
    descriptions
      .command("rewrite")
      .description("Fetch products from Shopify, plan description rewrites, and optionally apply them.")
      .option("--out <path>", "Plan output path", "reports/description-plan.json")
      .option("--model <model>", "OpenAI model for description generation", "gpt-5.4-mini")
      .option("--vibe <vibe>", "Description style brief", "local vehicle accessories store: practical, clear, trustworthy")
      .option("--no-ai", "Use the built-in professional description fallback only")
      .option("--strict-ai", "Fail instead of falling back if OpenAI is unavailable")
      .option("--include-unchanged", "Include products that do not need description changes in the plan")
      .option("--min-confidence <number>", "Minimum confidence to include changed descriptions", "0.75")
      .option("--confirm-update", "Apply the generated description changes to Shopify"),
  ).action(async (options: RewriteOptions) => {
    loadEnv();
    const { products, source } = await loadProductsForCommand(options);
    const plan = await buildDescriptionPlan(products, source, options);
    await writeJsonPlan(options.out, plan);
    printDescriptionPlanSummary(plan, options.out);

    if (options.confirmUpdate) {
      await applyDescriptionPlan(plan);
    } else {
      console.log("Dry run only. Add --confirm-update to apply these description changes.");
    }
  });

  descriptions
    .command("apply")
    .description("Apply changed descriptions from a description plan using direct Shopify Admin API credentials.")
    .requiredOption("--plan <path>", "Description plan JSON")
    .option("--confirm-update", "Required to perform Shopify description updates")
    .action(async (options: ApplyOptions) => {
      requireConfirmation(options.confirmUpdate, "Refusing to update Shopify descriptions without --confirm-update.");
      const plan = await readJsonPlan(options.plan, descriptionPlanSchema);
      await applyDescriptionPlan(plan);
    });

  return descriptions;
}

async function buildDescriptionPlan(
  products: ShopifyProduct[],
  source: string,
  options: Omit<PlanOptions, "input">,
): Promise<DescriptionPlan> {
  const useAi = options.ai !== false;
  let model = useAi ? options.model : "fallback";
  let decisions = fallbackDescriptionDecisions(products, options.vibe);

  if (useAi) {
    try {
      decisions = await aiDescriptionDecisions(products, options.model, options.vibe);
    } catch (error) {
      if (options.strictAi) throw error;
      model = `fallback (${options.model} unavailable: ${(error as Error).message})`;
      console.warn(`OpenAI unavailable; using description fallback. ${(error as Error).message}`);
    }
  }

  const minConfidence = Number(options.minConfidence);
  const filtered = decisions.filter((decision) =>
    options.includeUnchanged ? decision.confidence >= minConfidence : decision.changed && decision.confidence >= minConfidence,
  );

  return {
    generatedAt: new Date().toISOString(),
    source,
    productCount: products.length,
    model,
    vibe: options.vibe,
    dryRun: true,
    decisions: filtered,
  };
}

function printDescriptionPlanSummary(plan: DescriptionPlan, out: string): void {
  console.log(`Products: ${plan.productCount}`);
  console.log(`Description changes planned: ${plan.decisions.filter((decision) => decision.changed).length}`);
  console.log(`Wrote ${out}`);
}

async function applyDescriptionPlan(plan: DescriptionPlan): Promise<void> {
  const updates = plan.decisions.filter((decision) => decision.changed);
  const client = new DirectShopifyClient();
  let updated = 0;
  let failed = 0;

  for (const update of updates) {
    try {
      const result = await client.updateProductDescription(update.id, update.newDescriptionHtml);
      if (result.userErrors.length > 0) {
        failed += 1;
        console.error(`Failed ${update.id}: ${result.userErrors.map((error) => error.message).join("; ")}`);
      } else {
        updated += 1;
        console.log(`Updated ${update.id}: ${result.title}`);
      }
    } catch (error) {
      failed += 1;
      console.error(`Failed ${update.id}: ${(error as Error).message}`);
    }
  }

  console.log(`Description updates complete: ${updated} updated, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`Failed to update ${failed} Shopify product description${failed === 1 ? "" : "s"}.`);
  }
}
