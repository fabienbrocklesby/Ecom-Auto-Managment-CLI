import type { ProductSummary, ShopifyProduct } from "../shopify/types.js";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "anti",
  "auto",
  "car",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "truck",
  "universal",
  "vehicle",
  "with",
]);

export interface CandidateGroup {
  groupId: string;
  reason: string;
  products: ProductSummary[];
}

export function summarizeProduct(product: ShopifyProduct): ProductSummary {
  return {
    id: product.id,
    title: product.title,
    handle: product.handle,
    status: product.status,
    createdAt: product.createdAt,
    minPrice: product.priceRangeV2?.minVariantPrice?.amount ?? null,
    maxPrice: product.priceRangeV2?.maxVariantPrice?.amount ?? null,
    totalInventory: product.totalInventory,
    variantCount: product.variants.length,
    imageCount: product.media.length,
    descriptionSnippet: compactText(product.description ?? "").slice(0, 420),
    variantSummary: product.variants.slice(0, 12).map((variant) => {
      const options = variant.selectedOptions.map((option) => `${option.name}:${option.value}`).join(", ");
      return `${variant.title} | sku=${variant.sku ?? ""} | price=${variant.price ?? ""} | ${options}`;
    }),
    imageFingerprints: product.media
      .slice(0, 8)
      .map((media) => media.preview?.image?.url ?? "")
      .filter(Boolean)
      .map((url) => imageFingerprint(url)),
  };
}

export function buildCandidateGroups(products: ShopifyProduct[]): CandidateGroup[] {
  const summaries = products.map(summarizeProduct);
  const byExact = new Map<string, ProductSummary[]>();
  const byImage = new Map<string, ProductSummary[]>();

  for (const summary of summaries) {
    addToMap(byExact, normalizeTitle(summary.title), summary);
    for (const fingerprint of summary.imageFingerprints.slice(0, 3)) {
      addToMap(byImage, fingerprint, summary);
    }
  }

  const groups: CandidateGroup[] = [];
  const seen = new Set<string>();

  for (const [key, matches] of byExact.entries()) {
    if (matches.length < 2 || !key) continue;
    const group = uniqueProducts(matches);
    const id = groupId(group);
    if (seen.has(id)) continue;
    seen.add(id);
    groups.push({ groupId: `exact-title-${groups.length + 1}`, reason: "same normalized title", products: group });
  }

  for (const [key, matches] of byImage.entries()) {
    if (matches.length < 2 || !key) continue;
    const group = uniqueProducts(matches);
    const id = groupId(group);
    if (seen.has(id)) continue;
    seen.add(id);
    groups.push({ groupId: `same-image-${groups.length + 1}`, reason: "shared image fingerprint", products: group });
  }

  for (let i = 0; i < summaries.length; i += 1) {
    for (let j = i + 1; j < summaries.length; j += 1) {
      const a = summaries[i];
      const b = summaries[j];
      const score = tokenJaccard(a.title, b.title);
      if (score < 0.72) continue;
      const group = uniqueProducts([a, b]);
      const id = groupId(group);
      if (seen.has(id)) continue;
      seen.add(id);
      groups.push({
        groupId: `similar-title-${groups.length + 1}`,
        reason: `similar title token score ${score.toFixed(2)}`,
        products: group,
      });
    }
  }

  return mergeConnectedGroups(groups).sort((a, b) => b.products.length - a.products.length || a.groupId.localeCompare(b.groupId));
}

export function normalizeTitle(title: string): string {
  return tokens(title).join(" ");
}

export function tokenJaccard(a: string, b: string): number {
  const left = new Set(tokens(a));
  const right = new Set(tokens(b));
  if (left.size === 0 || right.size === 0) return 0;
  const intersection = [...left].filter((token) => right.has(token)).length;
  const union = new Set([...left, ...right]).size;
  return intersection / union;
}

function tokens(value: string): string[] {
  return compactText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
    .sort();
}

function compactText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function imageFingerprint(url: string): string {
  const file = url.split("/").pop()?.split("?")[0] ?? url;
  return file.replace(/_[0-9a-f-]{8,}(?=\.webp$|\.jpg$|\.png$)/i, "");
}

function addToMap(map: Map<string, ProductSummary[]>, key: string, product: ProductSummary): void {
  const current = map.get(key);
  if (current) current.push(product);
  else map.set(key, [product]);
}

function uniqueProducts(products: ProductSummary[]): ProductSummary[] {
  return [...new Map(products.map((product) => [product.id, product])).values()].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

function groupId(products: ProductSummary[]): string {
  return products.map((product) => product.id).sort().join("|");
}

function mergeConnectedGroups(groups: CandidateGroup[]): CandidateGroup[] {
  const byProduct = new Map<string, CandidateGroup[]>();
  for (const group of groups) {
    for (const product of group.products) addGroup(byProduct, product.id, group);
  }

  const merged: CandidateGroup[] = [];
  const visited = new Set<string>();
  for (const group of groups) {
    const seed = groupId(group.products);
    if (visited.has(seed)) continue;

    const queue = [group];
    const products = new Map<string, ProductSummary>();
    const reasons = new Set<string>();

    while (queue.length > 0) {
      const current = queue.pop()!;
      const currentId = groupId(current.products);
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      reasons.add(current.reason);

      for (const product of current.products) {
        products.set(product.id, product);
        for (const neighbor of byProduct.get(product.id) ?? []) {
          const neighborId = groupId(neighbor.products);
          if (!visited.has(neighborId)) queue.push(neighbor);
        }
      }
    }

    const productList = [...products.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    merged.push({
      groupId: `duplicate-family-${merged.length + 1}`,
      reason: [...reasons].sort().join("; "),
      products: productList,
    });
  }

  return merged;
}

function addGroup(map: Map<string, CandidateGroup[]>, key: string, group: CandidateGroup): void {
  const current = map.get(key);
  if (current) current.push(group);
  else map.set(key, [group]);
}
