export interface Money {
  amount: string;
  currencyCode: string;
}

export interface ProductVariant {
  id: string;
  title: string;
  sku: string | null;
  price: string | null;
  compareAtPrice: string | null;
  inventoryItem?: {
    id: string;
    unitCost?: Money | null;
  } | null;
  inventoryQuantity: number | null;
  selectedOptions: Array<{ name: string; value: string }>;
}

export interface ProductMedia {
  id: string;
  alt: string | null;
  mediaContentType: string;
  preview?: {
    image?: {
      url: string;
      altText: string | null;
      width: number | null;
      height: number | null;
    } | null;
  } | null;
}

export interface ShopifyProduct {
  id: string;
  title: string;
  handle: string;
  status: string;
  vendor: string | null;
  productType: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  description: string | null;
  descriptionHtml?: string | null;
  totalInventory: number | null;
  priceRangeV2?: {
    minVariantPrice: Money;
    maxVariantPrice: Money;
  } | null;
  variants: ProductVariant[];
  media: ProductMedia[];
}

export interface ProductSummary {
  id: string;
  title: string;
  handle: string;
  status: string;
  createdAt: string;
  minPrice: string | null;
  maxPrice: string | null;
  totalInventory: number | null;
  variantCount: number;
  imageCount: number;
  descriptionSnippet: string;
  variantSummary: string[];
  imageFingerprints: string[];
}
