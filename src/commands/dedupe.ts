import { Command } from "commander";
import { aiDecisions } from "../dedupe/ai.js";
import { loadEnv } from "../config/env.js";
import { buildCandidateGroups } from "../dedupe/normalize.js";
import type { DedupePlan } from "../dedupe/plan.js";
import { dedupePlanSchema, deterministicDecisions } from "../dedupe/plan.js";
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
  minConfidence: string;
}

interface DeleteOptions {
  plan: string;
  confirmDelete?: boolean;
}

type CleanOptions = Omit<AnalyzeOptions, "input"> & ProductSelectionOptions & { confirmDelete?: boolean };

export function makeDedupeCommand(): Command {
  const dedupe = new Command("dedupe").description("Find and remove duplicate Shopify imports.");

  dedupe
    .command("analyze")
    .description("Build an AI-backed duplicate deletion plan from a Shopify bulk JSONL export.")
    .requiredOption("--input <path>", "Shopify bulk JSONL export")
    .option("--out <path>", "Plan output path", "reports/dedupe-plan.json")
    .option("--model <model>", "OpenAI model for duplicate judgment", "gpt-5.4-mini")
    .option("--no-ai", "Use deterministic duplicate decisions only")
    .option("--strict-ai", "Fail instead of falling back to deterministic decisions if OpenAI is unavailable")
    .option("--min-confidence <number>", "Minimum confidence to include in plan", "0.75")
    .action(async (options: AnalyzeOptions) => {
      loadEnv();
      const products = await readProductsFromBulkJsonl(options.input);
      const plan = await buildDedupePlan(products, options.input, options);
      await writeJsonPlan(options.out, plan);
      printDedupePlanSummary(plan, options.out);
    });

  addProductSelectionOptions(
    dedupe
      .command("clean")
      .description("Fetch products from Shopify, plan duplicate cleanup, and optionally delete duplicates.")
      .option("--out <path>", "Plan output path", "reports/dedupe-plan.json")
      .option("--model <model>", "OpenAI model for duplicate judgment", "gpt-5.4-mini")
      .option("--no-ai", "Use deterministic duplicate decisions only")
      .option("--strict-ai", "Fail instead of falling back to deterministic decisions if OpenAI is unavailable")
      .option("--min-confidence <number>", "Minimum confidence to include in plan", "0.75")
      .option("--confirm-delete", "Delete products listed in the generated dedupe plan"),
  ).action(async (options: CleanOptions) => {
    loadEnv();
    const { products, source } = await loadProductsForCommand(options);
    const plan = await buildDedupePlan(products, source, options);
    await writeJsonPlan(options.out, plan);
    printDedupePlanSummary(plan, options.out);

    if (options.confirmDelete) {
      await applyDedupePlan(plan);
    } else {
      console.log("Dry run only. Add --confirm-delete to delete the planned duplicates.");
    }
  });

  dedupe
    .command("delete")
    .description("Delete products listed in a dedupe plan using direct Shopify Admin API credentials.")
    .requiredOption("--plan <path>", "Dedupe plan JSON")
    .option("--confirm-delete", "Required to perform Shopify deletes")
    .action(async (options: DeleteOptions) => {
      requireConfirmation(options.confirmDelete, "Refusing to delete without --confirm-delete.");
      const plan = await readJsonPlan(options.plan, dedupePlanSchema);
      await applyDedupePlan(plan);
    });

  return dedupe;
}

async function buildDedupePlan(products: ShopifyProduct[], source: string, options: Omit<AnalyzeOptions, "input">): Promise<DedupePlan> {
  const groups = buildCandidateGroups(products);
  const useAi = options.ai !== false;
  let model = useAi ? options.model : "heuristic";
  let rawDecisions = deterministicDecisions(groups);
  if (useAi) {
    try {
      rawDecisions = await aiDecisions(groups, options.model);
    } catch (error) {
      if (options.strictAi) throw error;
      model = `heuristic-fallback (${options.model} unavailable: ${(error as Error).message})`;
      console.warn(`OpenAI unavailable; using deterministic fallback. ${(error as Error).message}`);
    }
  }
  const minConfidence = Number(options.minConfidence);
  const decisions = rawDecisions.filter((decision) => decision.confidence >= minConfidence);

  return {
    generatedAt: new Date().toISOString(),
    source,
    productCount: products.length,
    candidateGroupCount: groups.length,
    model,
    dryRun: true,
    decisions,
  };
}

function printDedupePlanSummary(plan: DedupePlan, out: string): void {
  const deleteCount = new Set(plan.decisions.flatMap((decision) => decision.deleteIds)).size;
  console.log(`Products: ${plan.productCount}`);
  console.log(`Candidate groups: ${plan.candidateGroupCount}`);
  console.log(`Decisions: ${plan.decisions.length}`);
  console.log(`Products planned for deletion: ${deleteCount}`);
  console.log(`Wrote ${out}`);
}

async function applyDedupePlan(plan: DedupePlan): Promise<void> {
  const ids = [...new Set(plan.decisions.flatMap((decision) => decision.deleteIds))];
  const client = new DirectShopifyClient();

  for (const id of ids) {
    const result = await client.deleteProduct(id);
    if (result.userErrors.length > 0) {
      console.error(`Failed ${id}: ${result.userErrors.map((error) => error.message).join("; ")}`);
    } else {
      console.log(`Deleted ${result.deletedProductId ?? id}`);
    }
  }
}
