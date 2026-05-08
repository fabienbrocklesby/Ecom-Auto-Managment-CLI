import { describe, expect, it } from "vitest";
import { envStatus, readEnv } from "../src/config/env.js";

describe("environment configuration", () => {
  it("accepts the public env contract", () => {
    const env = readEnv({
      SHOPIFY_ADMIN_API_DOMAIN: "example.myshopify.com",
      SHOPIFY_ADMIN_API_ACCESS_TOKEN: "shpat_public_token",
      OPENAI_API_KEY: "sk-test",
    });

    expect(env).toEqual({
      SHOPIFY_ADMIN_API_DOMAIN: "example.myshopify.com",
      SHOPIFY_ADMIN_API_ACCESS_TOKEN: "shpat_public_token",
      SHOPIFY_ADMIN_API_VERSION: "2026-04",
      OPENAI_API_KEY: "sk-test",
    });
  });

  it("does not treat legacy token aliases as configured auth", () => {
    expect(() =>
      readEnv({
        SHOPIFY_ADMIN_API_DOMAIN: "example.myshopify.com",
        SHOPIFY_ACCESS_TOKEN: "shpat_legacy_token",
        SHOPIFY_APP_CLIENT_SECRET: "shpat_misnamed_token",
      }),
    ).toThrow("Missing SHOPIFY_ADMIN_API_ACCESS_TOKEN");
  });

  it("reports status without exposing secret values", () => {
    const status = envStatus({
      SHOPIFY_ADMIN_API_DOMAIN: "example.myshopify.com",
      SHOPIFY_ADMIN_API_ACCESS_TOKEN: "shpat_secret_value",
      OPENAI_API_KEY: "sk-secret",
    });

    expect(status.ok).toBe(true);
    expect(JSON.stringify(status)).not.toContain("shpat_secret_value");
    expect(JSON.stringify(status)).not.toContain("sk-secret");
  });
});
