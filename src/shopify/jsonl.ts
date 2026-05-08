import { readFile } from "node:fs/promises";
import type { ProductMedia, ProductVariant, ShopifyProduct } from "./types.js";

function isProduct(row: Record<string, unknown>): boolean {
  return typeof row.id === "string" && row.id.includes("/Product/") && !("__parentId" in row);
}

function isVariant(row: Record<string, unknown>): boolean {
  return typeof row.id === "string" && row.id.includes("/ProductVariant/");
}

function isMedia(row: Record<string, unknown>): boolean {
  return typeof row.id === "string" && row.id.includes("/MediaImage/");
}

export async function readProductsFromBulkJsonl(path: string): Promise<ShopifyProduct[]> {
  const text = await readFile(path, "utf8");
  const products = new Map<string, ShopifyProduct>();

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch (error) {
      throw new Error(`Invalid JSONL at line ${index + 1}: ${(error as Error).message}`);
    }

    if (isProduct(row)) {
      products.set(row.id as string, {
        id: row.id as string,
        title: String(row.title ?? ""),
        handle: String(row.handle ?? ""),
        status: String(row.status ?? ""),
        vendor: typeof row.vendor === "string" ? row.vendor : null,
        productType: typeof row.productType === "string" ? row.productType : null,
        tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
        createdAt: String(row.createdAt ?? ""),
        updatedAt: String(row.updatedAt ?? ""),
        description: typeof row.description === "string" ? row.description : null,
        descriptionHtml: typeof row.descriptionHtml === "string" ? row.descriptionHtml : null,
        totalInventory: typeof row.totalInventory === "number" ? row.totalInventory : null,
        priceRangeV2: row.priceRangeV2 as ShopifyProduct["priceRangeV2"],
        variants: [],
        media: [],
      });
      continue;
    }

    const parentId = typeof row.__parentId === "string" ? row.__parentId : null;
    const parent = parentId ? products.get(parentId) : undefined;
    if (!parent) continue;

    if (isVariant(row)) {
      parent.variants.push({
        id: row.id as string,
        title: String(row.title ?? ""),
        sku: typeof row.sku === "string" ? row.sku : null,
        price: typeof row.price === "string" ? row.price : null,
        compareAtPrice: typeof row.compareAtPrice === "string" ? row.compareAtPrice : null,
        inventoryItem: parseInventoryItem(row.inventoryItem),
        inventoryQuantity: typeof row.inventoryQuantity === "number" ? row.inventoryQuantity : null,
        selectedOptions: Array.isArray(row.selectedOptions)
          ? (row.selectedOptions as ProductVariant["selectedOptions"])
          : [],
      });
    } else if (isMedia(row)) {
      parent.media.push(row as unknown as ProductMedia);
    }
  }

  return [...products.values()];
}

function parseInventoryItem(value: unknown): ProductVariant["inventoryItem"] {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const unitCost = row.unitCost && typeof row.unitCost === "object" ? (row.unitCost as Record<string, unknown>) : null;
  return {
    id: String(row.id ?? ""),
    unitCost: unitCost
      ? {
          amount: String(unitCost.amount ?? ""),
          currencyCode: String(unitCost.currencyCode ?? ""),
        }
      : null,
  };
}
