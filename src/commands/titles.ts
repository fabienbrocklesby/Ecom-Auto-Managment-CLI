import { Command } from "commander";
import { loadEnv } from "../config/env.js";
import { readProductsFromBulkJsonl } from "../shopify/jsonl.js";
import { DirectShopifyClient } from "../shopify/direct-client.js";
import type { ShopifyProduct } from "../shopify/types.js";
import { readJsonPlan, requireConfirmation, writeJsonPlan } from "./plan-io.js";
import { addProductSelectionOptions, loadProductsForCommand, type ProductSelectionOptions } from "./product-selection.js";
import { aiTitleDecisions } from "../titles/ai.js";
import type { TitlePlan } from "../titles/plan.js";
import { fallbackTitleDecisions, titlePlanSchema } from "../titles/plan.js";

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

export function makeTitlesCommand(): Command {
  const titles = new Command("titles").description("Generate and apply professional product titles.");

  titles
    .command("plan")
    .description("Build a title rewrite plan from a Shopify bulk JSONL export.")
    .requiredOption("--input <path>", "Shopify bulk JSONL export")
    .option("--out <path>", "Plan output path", "reports/title-plan.json")
    .option("--model <model>", "OpenAI model for title generation", "gpt-5.4-mini")
    .option("--vibe <vibe>", "Title style brief", "local vehicle accessories store: concise, practical, trustworthy")
    .option("--no-ai", "Use the built-in professional title fallback only")
    .option("--strict-ai", "Fail instead of falling back if OpenAI is unavailable")
    .option("--include-unchanged", "Include products that do not need title changes in the plan")
    .option("--min-confidence <number>", "Minimum confidence to include changed titles", "0.75")
    .action(async (options: PlanOptions) => {
      loadEnv();
      const products = await readProductsFromBulkJsonl(options.input);
      const plan = await buildTitlePlan(products, options.input, options);
      await writeJsonPlan(options.out, plan);
      printTitlePlanSummary(plan, options.out);
    });

  addProductSelectionOptions(
    titles
      .command("rewrite")
      .description("Fetch products from Shopify, plan title rewrites, and optionally apply them.")
      .option("--out <path>", "Plan output path", "reports/title-plan.json")
      .option("--model <model>", "OpenAI model for title generation", "gpt-5.4-mini")
      .option("--vibe <vibe>", "Title style brief", "local vehicle accessories store: concise, practical, trustworthy")
      .option("--no-ai", "Use the built-in professional title fallback only")
      .option("--strict-ai", "Fail instead of falling back if OpenAI is unavailable")
      .option("--include-unchanged", "Include products that do not need title changes in the plan")
      .option("--min-confidence <number>", "Minimum confidence to include changed titles", "0.75")
      .option("--confirm-update", "Apply the generated title changes to Shopify"),
  ).action(async (options: RewriteOptions) => {
    loadEnv();
    const { products, source } = await loadProductsForCommand(options);
    const plan = await buildTitlePlan(products, source, options);
    await writeJsonPlan(options.out, plan);
    printTitlePlanSummary(plan, options.out);

    if (options.confirmUpdate) {
      await applyTitlePlan(plan);
    } else {
      console.log("Dry run only. Add --confirm-update to apply these title changes.");
    }
  });

  titles
    .command("apply")
    .description("Apply changed titles from a title plan using direct Shopify Admin API credentials.")
    .requiredOption("--plan <path>", "Title plan JSON")
    .option("--confirm-update", "Required to perform Shopify title updates")
    .action(async (options: ApplyOptions) => {
      requireConfirmation(options.confirmUpdate, "Refusing to update Shopify titles without --confirm-update.");
      const plan = await readJsonPlan(options.plan, titlePlanSchema);
      await applyTitlePlan(plan);
    });

  return titles;
}

async function buildTitlePlan(products: ShopifyProduct[], source: string, options: Omit<PlanOptions, "input">): Promise<TitlePlan> {
  const useAi = options.ai !== false;
  let model = useAi ? options.model : "fallback";
  let decisions = fallbackTitleDecisions(products, options.vibe);

  if (useAi) {
    try {
      decisions = await aiTitleDecisions(products, options.model, options.vibe);
    } catch (error) {
      if (options.strictAi) throw error;
      model = `fallback (${options.model} unavailable: ${(error as Error).message})`;
      console.warn(`OpenAI unavailable; using title fallback. ${(error as Error).message}`);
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

function printTitlePlanSummary(plan: TitlePlan, out: string): void {
  console.log(`Products: ${plan.productCount}`);
  console.log(`Title changes planned: ${plan.decisions.filter((decision) => decision.changed).length}`);
  console.log(`Wrote ${out}`);
}

async function applyTitlePlan(plan: TitlePlan): Promise<void> {
  const updates = plan.decisions.filter((decision) => decision.changed);
  const client = new DirectShopifyClient();
  let updated = 0;
  let failed = 0;

  for (const update of updates) {
    try {
      const result = await client.updateProductTitle(update.id, update.newTitle);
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

  console.log(`Title updates complete: ${updated} updated, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`Failed to update ${failed} Shopify product title${failed === 1 ? "" : "s"}.`);
  }
}
