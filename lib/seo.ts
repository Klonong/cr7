import { STORE_CONFIG } from "@/config/store";
import type { Category, Product } from "@/interface/catalog";
import type { SeoBreadcrumbItem } from "@/interface/seo";
import { getProductVariantDetails } from "@/lib/format";

const DEFAULT_SITE_URL = "https://cr7racing.com";

function normalizeSiteUrl(raw: string | undefined): string {
  const value = (raw || "").trim().replace(/\/+$/, "");
  if (!value) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Fall back to default canonical domain when env is malformed
  }
  return DEFAULT_SITE_URL;
}

export const SITE_URL = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return SITE_URL;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/")
    ? pathOrUrl
    : `/${pathOrUrl}`;
  return `${SITE_URL}${normalizedPath}`;
}

export function summarizeDescription(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= 160) return normalized;

  const preview = normalized.slice(0, 159);
  const lastSpace = preview.lastIndexOf(" ");
  return `${lastSpace > 100 ? preview.slice(0, lastSpace) : preview}…`;
}

/**
 * Safely serializes JSON-LD while escaping `<` to prevent `</script>` XSS injection
 * (per official Next.js 16 JSON-LD security guidance).
 */
export function serializeJsonLd(
  data: Record<string, unknown> | Array<Record<string, unknown>>
): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: STORE_CONFIG.brandName,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: toAbsoluteUrl("/images/cr7-logo.png"),
    },
    description:
      "Katalog resmi aksesoris motor, lampu LED Bi-LED projector, SQL laser, dan part CNC presisi CR7 Racing Indonesia.",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Jakarta",
      addressCountry: "ID",
    },
    sameAs: [
      STORE_CONFIG.instagramUrl,
      STORE_CONFIG.youtubeChannelUrl,
      STORE_CONFIG.tiktokUrl,
      STORE_CONFIG.officialShopeeUrl,
    ],
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer service",
        availableLanguage: ["Indonesian"],
        url: STORE_CONFIG.whatsappConsultUrl,
      },
    ],
  };
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: STORE_CONFIG.brandName,
    inLanguage: "id-ID",
    publisher: {
      "@id": `${SITE_URL}/#organization`,
    },
  };
}

export function buildBreadcrumbJsonLd(
  items: readonly SeoBreadcrumbItem[]
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(item.path),
    })),
  };
}

export function buildCatalogCollectionJsonLd(
  products: readonly Product[],
  { name, path }: SeoBreadcrumbItem
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    url: toAbsoluteUrl(path),
    inLanguage: "id-ID",
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: products.length,
      itemListElement: products.map((product, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: toAbsoluteUrl(`/products/${product.slug}`),
        name: product.name,
      })),
    },
  };
}

export function buildProductJsonLd(
  product: Product,
  category?: Category
): Record<string, unknown> {
  const productUrl = toAbsoluteUrl(`/products/${product.slug}`);
  const images = product.images.map((img) => toAbsoluteUrl(img.url));
  const { price, sku, inStock } = getProductVariantDetails(product, product.variants?.[0]);

  const additionalProperty = Object.entries(product.fullSpecs).map(
    ([name, value]) => ({
      "@type": "PropertyValue",
      name,
      value,
    })
  );

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${productUrl}#product`,
    name: product.name,
    sku,
    description: product.description,
    ...(images.length > 0 ? { image: images } : {}),
    url: productUrl,
    category: category?.name ?? product.category,
    brand: {
      "@type": "Brand",
      name: STORE_CONFIG.brandName,
    },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: product.currency,
      price,
      availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": `${SITE_URL}/#organization` },
    },
    ...(additionalProperty.length > 0 ? { additionalProperty } : {}),
  };
}

export function buildAboutPageJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "Tentang CR7 Racing",
    url: toAbsoluteUrl("/about"),
    inLanguage: "id-ID",
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: { "@id": `${SITE_URL}/#organization` },
  };
}
