import type { MetadataRoute } from "next";
import { getCatalogProducts } from "@/lib/server/catalog-service";
import { getCatalogCategories } from "@/lib/server/category-service";
import { getCategoryPath } from "@/lib/catalog-paths";
import { toAbsoluteUrl } from "@/lib/seo";

function escapeImageUrl(url: string): string {
  // The metadata route writes image URLs directly into the XML.
  return url.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories] = await Promise.all([
    getCatalogProducts(),
    getCatalogCategories(),
  ]);
  const populatedCategories = new Set(products.map((product) => product.category));

  return [
    ...["/", "/products", "/about"].map((path) => ({ url: toAbsoluteUrl(path) })),
    ...categories
      .filter((category) => populatedCategories.has(category.slug))
      .map((category) => ({ url: toAbsoluteUrl(getCategoryPath(category.slug)) })),
    ...products.map((product) => ({
      url: toAbsoluteUrl(`/products/${product.slug}`),
      lastModified: product.updatedAt,
      images: [...new Set(product.images.map((image) => escapeImageUrl(toAbsoluteUrl(image.url))))],
    })),
  ];
}
