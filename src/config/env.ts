import { config } from "dotenv";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SHOPIFY_ADMIN_API_VERSION = "2026-04";

export const REQUIRED_ENV_KEYS = [
  "SHOPIFY_ADMIN_API_DOMAIN",
  "SHOPIFY_ADMIN_API_ACCESS_TOKEN",
] as const;

export const OPTIONAL_ENV_KEYS = [
  "SHOPIFY_ADMIN_API_VERSION",
  "OPENAI_API_KEY",
] as const;

export interface AppEnv {
  OPENAI_API_KEY?: string;
  SHOPIFY_ADMIN_API_DOMAIN: string;
  SHOPIFY_ADMIN_API_VERSION: string;
  SHOPIFY_ADMIN_API_ACCESS_TOKEN: string;
}

export interface EnvStatus {
  ok: boolean;
  envPath: string;
  required: Record<(typeof REQUIRED_ENV_KEYS)[number], boolean>;
  optional: Record<(typeof OPTIONAL_ENV_KEYS)[number], boolean>;
  shopifyAdminApiVersion: string;
}

let loaded: AppEnv | null = null;

export function loadEnv(): AppEnv {
  if (loaded) return loaded;
  config({ path: envPath(), quiet: true });
  loaded = readEnv(process.env);
  return loaded;
}

export function readEnv(source: NodeJS.ProcessEnv): AppEnv {
  const shopifyAdminApiDomain = readRequired(source, "SHOPIFY_ADMIN_API_DOMAIN");
  const shopifyAdminApiAccessToken = readRequired(source, "SHOPIFY_ADMIN_API_ACCESS_TOKEN");

  return {
    OPENAI_API_KEY: readOptional(source, "OPENAI_API_KEY"),
    SHOPIFY_ADMIN_API_DOMAIN: shopifyAdminApiDomain,
    SHOPIFY_ADMIN_API_VERSION: readOptional(source, "SHOPIFY_ADMIN_API_VERSION") ?? DEFAULT_SHOPIFY_ADMIN_API_VERSION,
    SHOPIFY_ADMIN_API_ACCESS_TOKEN: shopifyAdminApiAccessToken,
  };
}

export function envStatus(source: NodeJS.ProcessEnv = process.env): EnvStatus {
  const version = readOptional(source, "SHOPIFY_ADMIN_API_VERSION") ?? DEFAULT_SHOPIFY_ADMIN_API_VERSION;
  const required = {
    SHOPIFY_ADMIN_API_DOMAIN: Boolean(readOptional(source, "SHOPIFY_ADMIN_API_DOMAIN")),
    SHOPIFY_ADMIN_API_ACCESS_TOKEN: Boolean(readOptional(source, "SHOPIFY_ADMIN_API_ACCESS_TOKEN")),
  };
  const optional = {
    SHOPIFY_ADMIN_API_VERSION: Boolean(readOptional(source, "SHOPIFY_ADMIN_API_VERSION")),
    OPENAI_API_KEY: Boolean(readOptional(source, "OPENAI_API_KEY")),
  };

  return {
    ok: Object.values(required).every(Boolean),
    envPath: envPath(),
    required,
    optional,
    shopifyAdminApiVersion: version,
  };
}

export function resetEnvCache(): void {
  loaded = null;
}

function readRequired(source: NodeJS.ProcessEnv, key: (typeof REQUIRED_ENV_KEYS)[number]): string {
  const value = readOptional(source, key);
  if (!value) throw new Error(`Missing ${key} in .env.`);
  return value;
}

function readOptional(source: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = source[key]?.trim();
  return value ? value : undefined;
}

function envPath(): string {
  if (process.env.DOTENV_CONFIG_PATH) return process.env.DOTENV_CONFIG_PATH;

  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = path.dirname(currentFile);
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(currentDir, "../.env"),
    path.resolve(currentDir, "../../.env"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0];
}
