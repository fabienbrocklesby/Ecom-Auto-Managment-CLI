import { loadEnv } from "../config/env.js";
import type { ShopifyProduct } from "./types.js";

export interface ShopifyProductListOptions {
  query?: string;
  limit?: number;
  pageSize?: number;
  sortKey?: "CREATED_AT" | "UPDATED_AT" | "TITLE" | "ID";
  reverse?: boolean;
}

export interface ShopifyDeleteResult {
  id: string;
  deletedProductId: string | null;
  userErrors: Array<{ field?: string[] | null; message: string }>;
}

export interface ShopifyProductUpdateResult {
  id: string;
  title: string | null;
  descriptionHtml?: string | null;
  userErrors: Array<{ field?: string[] | null; message: string }>;
}

export interface ShopifyVariantPriceUpdate {
  id: string;
  price: string;
  compareAtPrice: string | null;
}

export interface ShopifyVariantBulkUpdateResult {
  productId: string;
  variantIds: string[];
  userErrors: Array<{ field?: string[] | null; message: string }>;
}

export interface ShopifyProductMediaDeleteResult {
  productId: string;
  deletedMediaIds: string[];
  deletedProductImageIds: string[];
  userErrors: Array<{ field?: string[] | null; message: string }>;
}

export class DirectShopifyClient {
  private readonly domain: string;
  private readonly version: string;
  private readonly accessToken: string;

  constructor() {
    const env = loadEnv();
    this.domain = env.SHOPIFY_ADMIN_API_DOMAIN;
    this.version = env.SHOPIFY_ADMIN_API_VERSION;
    this.accessToken = env.SHOPIFY_ADMIN_API_ACCESS_TOKEN;
  }

  async deleteProduct(id: string): Promise<ShopifyDeleteResult> {
    const data = await this.graphql<{
      productDelete: {
        deletedProductId: string | null;
        userErrors: Array<{ field?: string[] | null; message: string }>;
      };
    }>(
      `mutation DeleteProduct($input: ProductDeleteInput!, $synchronous: Boolean!) {
        productDelete(input: $input, synchronous: $synchronous) {
          deletedProductId
          userErrors { field message }
        }
      }`,
      { input: { id }, synchronous: true },
    );

    return {
      id,
      deletedProductId: data.productDelete.deletedProductId,
      userErrors: data.productDelete.userErrors,
    };
  }

  async updateProductTitle(id: string, title: string): Promise<ShopifyProductUpdateResult> {
    const data = await this.graphql<{
      productUpdate: {
        product: { id: string; title: string } | null;
        userErrors: Array<{ field?: string[] | null; message: string }>;
      };
    }>(
      `mutation UpdateProductTitle($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product { id title }
          userErrors { field message }
        }
      }`,
      { product: { id, title } },
    );

    return {
      id,
      title: data.productUpdate.product?.title ?? null,
      userErrors: data.productUpdate.userErrors,
    };
  }

  async updateProductDescription(id: string, descriptionHtml: string): Promise<ShopifyProductUpdateResult> {
    const data = await this.graphql<{
      productUpdate: {
        product: { id: string; title: string; descriptionHtml: string } | null;
        userErrors: Array<{ field?: string[] | null; message: string }>;
      };
    }>(
      `mutation UpdateProductDescription($product: ProductUpdateInput!) {
        productUpdate(product: $product) {
          product { id title descriptionHtml }
          userErrors { field message }
        }
      }`,
      { product: { id, descriptionHtml } },
    );

    return {
      id,
      title: data.productUpdate.product?.title ?? null,
      descriptionHtml: data.productUpdate.product?.descriptionHtml ?? null,
      userErrors: data.productUpdate.userErrors,
    };
  }

  async updateProductVariantPrices(
    productId: string,
    variants: ShopifyVariantPriceUpdate[],
  ): Promise<ShopifyVariantBulkUpdateResult> {
    const data = await this.graphql<{
      productVariantsBulkUpdate: {
        productVariants: Array<{ id: string }>;
        userErrors: Array<{ field?: string[] | null; message: string }>;
      };
    }>(
      `mutation UpdateVariantPrices($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkUpdate(productId: $productId, variants: $variants, allowPartialUpdates: true) {
          productVariants { id }
          userErrors { field message }
        }
      }`,
      { productId, variants },
    );

    return {
      productId,
      variantIds: data.productVariantsBulkUpdate.productVariants.map((variant) => variant.id),
      userErrors: data.productVariantsBulkUpdate.userErrors,
    };
  }

  async deleteProductMedia(productId: string, mediaIds: string[]): Promise<ShopifyProductMediaDeleteResult> {
    const data = await this.graphql<{
      productDeleteMedia: {
        deletedMediaIds: string[] | null;
        deletedProductImageIds: string[] | null;
        mediaUserErrors: Array<{ field?: string[] | null; message: string }>;
      };
    }>(
      `mutation DeleteProductMedia($productId: ID!, $mediaIds: [ID!]!) {
        productDeleteMedia(productId: $productId, mediaIds: $mediaIds) {
          deletedMediaIds
          deletedProductImageIds
          mediaUserErrors { field message }
        }
      }`,
      { productId, mediaIds },
    );

    return {
      productId,
      deletedMediaIds: data.productDeleteMedia.deletedMediaIds ?? [],
      deletedProductImageIds: data.productDeleteMedia.deletedProductImageIds ?? [],
      userErrors: data.productDeleteMedia.mediaUserErrors,
    };
  }

  async listProducts(options: ShopifyProductListOptions = {}): Promise<ShopifyProduct[]> {
    const limit = options.limit ?? 250;
    const pageSize = Math.min(Math.max(options.pageSize ?? 100, 1), 250, limit);
    const products: ShopifyProduct[] = [];
    let after: string | null = null;

    do {
      const data: ShopifyProductsResponse = await this.graphql<ShopifyProductsResponse>(
        `query ProductsForAutomation(
          $first: Int!,
          $after: String,
          $query: String,
          $sortKey: ProductSortKeys,
          $reverse: Boolean!
        ) {
          products(first: $first, after: $after, query: $query, sortKey: $sortKey, reverse: $reverse) {
            edges {
              cursor
              node {
                id
                title
                handle
                status
                vendor
                productType
                tags
                createdAt
                updatedAt
                description
                descriptionHtml
                totalInventory
                priceRangeV2 {
                  minVariantPrice { amount currencyCode }
                  maxVariantPrice { amount currencyCode }
                }
                variants(first: 250) {
                  nodes {
                    id
                    title
                    sku
                    price
                    compareAtPrice
                    inventoryQuantity
                    selectedOptions { name value }
                    inventoryItem {
                      id
                      unitCost { amount currencyCode }
                    }
                  }
                }
                media(first: 50) {
                  nodes {
                    id
                    alt
                    mediaContentType
                    preview {
                      image {
                        url
                        altText
                        width
                        height
                      }
                    }
                  }
                }
              }
            }
            pageInfo {
              hasNextPage
              endCursor
            }
          }
        }`,
        {
          first: Math.min(pageSize, limit - products.length),
          after,
          query: options.query || undefined,
          sortKey: options.sortKey,
          reverse: options.reverse ?? false,
        },
      );

      for (const edge of data.products.edges) {
        products.push(toShopifyProduct(edge.node));
        if (products.length >= limit) break;
      }

      after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    } while (after && products.length < limit);

    return products;
  }

  private async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const response = await retryFetch(
      `https://${this.domain}/admin/api/${this.version}/graphql.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": this.accessToken,
        },
        body: JSON.stringify({ query, variables }),
      },
      `Shopify GraphQL ${operationLabel(query)}`,
    );
    const json = (await response.json().catch((error: unknown) => {
      throw new Error(`Shopify GraphQL returned invalid JSON (${response.status}): ${(error as Error).message}`);
    })) as { data?: T; errors?: unknown };
    if (!response.ok || json.errors || !json.data) {
      throw new Error(
        `Shopify GraphQL failed (${response.status}): ${JSON.stringify(json.errors ?? json)}`,
      );
    }
    return json.data;
  }
}

async function retryFetch(url: string, init: RequestInit, context: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (!isRetryableStatus(response.status) || attempt === 4) return response;
      await sleep(delayForAttempt(attempt));
      continue;
    } catch (error) {
      lastError = error;
      if (attempt === 4) break;
      await sleep(delayForAttempt(attempt));
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  const cause = lastError instanceof Error && "cause" in lastError ? String(lastError.cause) : "";
  throw new Error(`${context} network request failed after retries: ${message}${cause ? ` (${cause})` : ""}`);
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function delayForAttempt(attempt: number): number {
  return Math.min(15_000, 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 300));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function operationLabel(query: string): string {
  const match = query.match(/\b(query|mutation)\s+([A-Za-z0-9_]+)/);
  return match ? `${match[1]} ${match[2]}` : "operation";
}

interface ShopifyProductNode extends Omit<ShopifyProduct, "variants" | "media"> {
  variants: { nodes: ShopifyProduct["variants"] };
  media: { nodes: ShopifyProduct["media"] };
}

interface ShopifyProductsResponse {
  products: {
    edges: Array<{
      cursor: string;
      node: ShopifyProductNode;
    }>;
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
  };
}

function toShopifyProduct(node: ShopifyProductNode): ShopifyProduct {
  return {
    id: node.id,
    title: node.title,
    handle: node.handle,
    status: node.status,
    vendor: node.vendor,
    productType: node.productType,
    tags: node.tags,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    description: node.description,
    descriptionHtml: node.descriptionHtml,
    totalInventory: node.totalInventory,
    priceRangeV2: node.priceRangeV2,
    variants: node.variants.nodes,
    media: node.media.nodes,
  };
}
