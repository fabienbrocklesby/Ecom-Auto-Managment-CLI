import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Command } from "commander";
import { readProductsFromBulkJsonl } from "../shopify/jsonl.js";
import { DirectShopifyClient } from "../shopify/direct-client.js";
import type { ShopifyProduct } from "../shopify/types.js";

export interface ProductSelectionOptions {
  input?: string;
  query?: string;
  all?: boolean;
  addedToday?: boolean;
  addedSince?: string;
  addedBefore?: string;
  limit: string;
  pageSize: string;
  timezone: string;
  snapshotOut?: string;
}

export interface LoadedProducts {
  products: ShopifyProduct[];
  source: string;
}

export function addProductSelectionOptions(command: Command): Command {
  return command
    .option("--input <path>", "Use a Shopify bulk JSONL export instead of fetching live products")
    .option("--all", "Fetch all products up to --limit")
    .option("--query <query>", "Shopify product search query, for example 'status:active vendor:Acme'")
    .option("--added-today", "Fetch products created today in --timezone")
    .option("--added-since <date>", "Fetch products created on or after a date or ISO timestamp")
    .option("--added-before <date>", "Fetch products created before a date or ISO timestamp")
    .option("--limit <number>", "Maximum products to fetch from Shopify", "250")
    .option("--page-size <number>", "Shopify products per request, max 250", "100")
    .option("--timezone <timezone>", "Timezone for date shortcuts like --added-today", "Pacific/Auckland")
    .option("--snapshot-out <path>", "Save the fetched Shopify products as JSON for review");
}

export async function loadProductsForCommand(options: ProductSelectionOptions): Promise<LoadedProducts> {
  if (options.input) {
    return {
      products: await readProductsFromBulkJsonl(options.input),
      source: options.input,
    };
  }

  const query = buildProductQuery(options);
  if (!query && !options.all) {
    throw new Error("Choose products with --added-today, --added-since, --query, --all, or --input.");
  }

  const client = new DirectShopifyClient();
  const products = await client.listProducts({
    query,
    limit: readPositiveInt(options.limit, "limit"),
    pageSize: readPositiveInt(options.pageSize, "page-size"),
    sortKey: usesCreatedAtFilter(options) || options.all ? "CREATED_AT" : undefined,
    reverse: true,
  });

  if (options.snapshotOut) {
    await mkdir(path.dirname(options.snapshotOut), { recursive: true });
    await writeFile(options.snapshotOut, `${JSON.stringify(products, null, 2)}\n`);
  }

  return {
    products,
    source: `shopify:${query || "all products"}`,
  };
}

export function buildProductQuery(options: ProductSelectionOptions, now = new Date()): string {
  const clauses: string[] = [];
  if (options.query?.trim()) clauses.push(options.query.trim());

  if (options.addedToday) {
    const today = todayDateInTimeZone(now, options.timezone);
    clauses.push(createdAtClause(">=", zonedDateStartIso(today, options.timezone)));
    clauses.push(createdAtClause("<", zonedDateStartIso(addDays(today, 1), options.timezone)));
  }

  if (options.addedSince) {
    clauses.push(createdAtClause(">=", dateOptionToIso(options.addedSince, options.timezone)));
  }

  if (options.addedBefore) {
    clauses.push(createdAtClause("<", dateOptionToIso(options.addedBefore, options.timezone)));
  }

  return clauses.join(" ");
}

function createdAtClause(comparator: ">=" | "<", iso: string): string {
  return `created_at:${comparator}'${iso}'`;
}

function usesCreatedAtFilter(options: ProductSelectionOptions): boolean {
  return Boolean(options.addedToday || options.addedSince || options.addedBefore);
}

function dateOptionToIso(value: string, timeZone: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return zonedDateStartIso(value, timeZone);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date "${value}". Use YYYY-MM-DD or an ISO timestamp.`);
  }
  return date.toISOString();
}

function todayDateInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error(`Unable to resolve date for timezone ${timeZone}.`);
  return `${year}-${month}-${day}`;
}

function zonedDateStartIso(date: string, timeZone: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) throw new Error(`Invalid date "${date}". Use YYYY-MM-DD.`);

  let utc = Date.UTC(year, month - 1, day, 0, 0, 0);
  utc -= timeZoneOffsetMs(new Date(utc), timeZone);
  utc = Date.UTC(year, month - 1, day, 0, 0, 0) - timeZoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc).toISOString();
}

function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - date.getTime();
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

function readPositiveInt(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`--${name} must be a positive integer.`);
  return parsed;
}
