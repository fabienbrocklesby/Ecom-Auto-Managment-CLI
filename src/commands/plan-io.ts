import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z, type ZodType } from "zod";

export const userErrorSchema = z.object({
  field: z.array(z.string()).nullable().optional(),
  message: z.string(),
});

export function requireConfirmation(value: boolean | undefined, message: string): void {
  if (!value) throw new Error(message);
}

export async function writeJsonPlan<T>(out: string, plan: T): Promise<void> {
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify(plan, null, 2)}\n`);
}

export async function readJsonPlan<T>(filePath: string, schema: ZodType<T>): Promise<T> {
  const raw = await readFile(filePath, "utf8");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid plan JSON at ${filePath}: ${(error as Error).message}`);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "plan"}: ${issue.message}`).join("; ");
    throw new Error(`Invalid plan file ${filePath}: ${issues}`);
  }

  return parsed.data;
}
