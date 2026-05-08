import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Command } from "commander";
import { loadEnv } from "../config/env.js";
import { addProductSelectionOptions, loadProductsForCommand, type ProductSelectionOptions } from "./product-selection.js";

interface ExportOptions extends ProductSelectionOptions {
  out: string;
}

export function makeProductsCommand(): Command {
  const products = new Command("products").description("Fetch and inspect live Shopify products.");

  addProductSelectionOptions(
    products
      .command("list")
      .description("List selected Shopify products.")
      .option("--fields <fields>", "Comma-separated fields to print", "title,handle,createdAt"),
  ).action(async (options: ProductSelectionOptions & { fields: string }) => {
    loadEnv();
    const { products: selected, source } = await loadProductsForCommand(options);
    const fields = options.fields.split(",").map((field) => field.trim()).filter(Boolean);
    console.log(`Source: ${source}`);
    console.log(`Products: ${selected.length}`);
    for (const product of selected) {
      console.log(fields.map((field) => valueForField(product as unknown as Record<string, unknown>, field)).join(" | "));
    }
  });

  addProductSelectionOptions(
    products
      .command("export")
      .description("Export selected Shopify products to JSON.")
      .requiredOption("--out <path>", "Output JSON path"),
  ).action(async (options: ExportOptions) => {
    loadEnv();
    const { products: selected, source } = await loadProductsForCommand(options);
    await mkdir(path.dirname(options.out), { recursive: true });
    await writeFile(options.out, `${JSON.stringify({ source, products: selected }, null, 2)}\n`);
    console.log(`Products: ${selected.length}`);
    console.log(`Wrote ${options.out}`);
  });

  return products;
}

function valueForField(product: Record<string, unknown>, field: string): string {
  const value = product[field];
  if (Array.isArray(value)) return value.join(",");
  if (value === null || value === undefined) return "";
  return String(value);
}
