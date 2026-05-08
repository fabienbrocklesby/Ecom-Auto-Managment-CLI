import { z } from "zod";
import type { CandidateGroup } from "./normalize.js";

export interface DuplicateDecision {
  groupId: string;
  duplicateType: "exact" | "essentially_same" | "not_duplicate";
  keepId: string | null;
  deleteIds: string[];
  confidence: number;
  reason: string;
}

export interface DedupePlan {
  generatedAt: string;
  source: string;
  productCount: number;
  candidateGroupCount: number;
  model: string;
  dryRun: boolean;
  decisions: DuplicateDecision[];
}

export const dedupePlanSchema = z.object({
  generatedAt: z.string(),
  source: z.string(),
  productCount: z.number(),
  candidateGroupCount: z.number(),
  model: z.string(),
  dryRun: z.boolean(),
  decisions: z.array(z.object({
    groupId: z.string(),
    duplicateType: z.enum(["exact", "essentially_same", "not_duplicate"]),
    keepId: z.string().nullable(),
    deleteIds: z.array(z.string()),
    confidence: z.number(),
    reason: z.string(),
  })),
}) satisfies z.ZodType<DedupePlan>;

export function deterministicDecisions(groups: CandidateGroup[]): DuplicateDecision[] {
  return groups
    .filter((group) => group.products.length > 1)
    .map((group) => {
      const sorted = [...group.products].sort((a, b) => {
        const aSuffix = /-\d+$/.test(a.handle) ? 1 : 0;
        const bSuffix = /-\d+$/.test(b.handle) ? 1 : 0;
        return aSuffix - bSuffix || b.imageCount - a.imageCount || b.variantCount - a.variantCount || a.id.localeCompare(b.id);
      });
      const [keep, ...deletes] = sorted;
      return {
        groupId: group.groupId,
        duplicateType: group.reason.includes("same normalized title") ? "exact" : "essentially_same",
        keepId: keep.id,
        deleteIds: deletes.map((product) => product.id),
        confidence: group.reason.includes("same normalized title") ? 0.98 : 0.84,
        reason: `Heuristic: ${group.reason}. Kept ${keep.handle}; delete likely duplicate handles ${deletes.map((p) => p.handle).join(", ")}.`,
      };
    });
}
