import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readJsonPlan, requireConfirmation } from "../src/commands/plan-io.js";
import { titlePlanSchema } from "../src/titles/plan.js";

describe("plan IO", () => {
  it("rejects malformed JSON before command application", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "shopify-catalog-plan-"));
    const planPath = path.join(dir, "bad-plan.json");
    await writeFile(planPath, "{ nope");

    await expect(readJsonPlan(planPath, titlePlanSchema)).rejects.toThrow("Invalid plan JSON");
  });

  it("rejects wrong-shape plan files before command application", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "shopify-catalog-plan-"));
    const planPath = path.join(dir, "wrong-plan.json");
    await writeFile(planPath, JSON.stringify({ decisions: "not an array" }));

    await expect(readJsonPlan(planPath, titlePlanSchema)).rejects.toThrow("Invalid plan file");
  });

  it("keeps mutation commands behind explicit confirmation", () => {
    expect(() => requireConfirmation(false, "Refusing to update Shopify titles without --confirm-update."))
      .toThrow("Refusing to update Shopify titles without --confirm-update.");
  });
});
