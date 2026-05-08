import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { createProgram } from "../src/cli.js";

const execFileAsync = promisify(execFile);

describe("CLI", () => {
  it("defines the public command name", () => {
    expect(createProgram().name()).toBe("shopify-catalog");
  });

  it("refuses apply commands without confirmation before reading a plan", async () => {
    await expect(createProgram().parseAsync([
      "node",
      "shopify-catalog",
      "titles",
      "apply",
      "--plan",
      "missing.json",
    ])).rejects.toThrow("Refusing to update Shopify titles without --confirm-update.");
  });

  it("runs help and version from the compiled CLI", async () => {
    await execFileAsync("pnpm", ["build"], { cwd: process.cwd() });

    const help = await execFileAsync(process.execPath, ["dist/cli.js", "--help"], { cwd: process.cwd() });
    expect(help.stdout).toContain("Usage: shopify-catalog");

    const version = await execFileAsync(process.execPath, ["dist/cli.js", "--version"], { cwd: process.cwd() });
    expect(version.stdout.trim()).toBe("0.1.0");
  });

  it("runs doctor without printing secret values", async () => {
    await execFileAsync("pnpm", ["build"], { cwd: process.cwd() });

    const result = await execFileAsync(process.execPath, ["dist/cli.js", "doctor"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DOTENV_CONFIG_PATH: "/tmp/shopify-catalog-missing-env",
        SHOPIFY_ADMIN_API_DOMAIN: "example.myshopify.com",
        SHOPIFY_ADMIN_API_ACCESS_TOKEN: "shpat_secret_value",
        OPENAI_API_KEY: "sk-secret",
      },
    });

    expect(result.stdout).toContain("\"ok\": true");
    expect(result.stdout).not.toContain("shpat_secret_value");
    expect(result.stdout).not.toContain("sk-secret");
  });
});
