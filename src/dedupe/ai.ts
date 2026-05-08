import OpenAI from "openai";
import { runChunkedWithRetry } from "../openai/retry.js";
import type { CandidateGroup } from "./normalize.js";
import type { DuplicateDecision } from "./plan.js";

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
          groupId: { type: "string" },
          duplicateType: { type: "string", enum: ["exact", "essentially_same", "not_duplicate"] },
          keepId: { type: ["string", "null"] },
          deleteIds: { type: "array", items: { type: "string" } },
          confidence: { type: "number", minimum: 0, maximum: 1 },
          reason: { type: "string" },
        },
        required: ["groupId", "duplicateType", "keepId", "deleteIds", "confidence", "reason"],
      },
    },
  },
  required: ["decisions"],
} as const;

export async function aiDecisions(groups: CandidateGroup[], model: string): Promise<DuplicateDecision[]> {
  if (groups.length === 0) return [];

  const client = new OpenAI();
  const decisions = await runChunkedWithRetry({
    items: groups,
    initialChunkSize: 15,
    minChunkSize: 3,
    runChunk: async (chunk) => {
    const response = await client.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You identify duplicate Shopify products imported from AliExpress-style listings. Delete only products that are essentially the same sellable item, even when wording, supplier, price, or images differ slightly. Keep the best canonical product: prefer a non-suffixed handle, richer media, richer variants, better inventory, and earlier creation when otherwise tied. Return not_duplicate when uncertain.",
        },
        {
          role: "user",
          content: JSON.stringify({ candidateGroups: chunk }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "shopify_duplicate_plan",
          schema,
          strict: true,
        },
      },
    });

      return (JSON.parse(response.output_text) as { decisions: DuplicateDecision[] }).decisions;
    },
  });

  return decisions.filter((decision) => decision.duplicateType !== "not_duplicate" && decision.deleteIds.length > 0);
}
