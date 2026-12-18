import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { CatalogBrowser } from "@/components/catalog/catalog-browser";
import { FeaturedGrid } from "@/components/catalog/featured-grid";
import { getCategoryPath } from "@/lib/catalog-paths";
import { getCatalogProducts } from "@/lib/server/catalog-service";
import { getCatalogCategories } from "@/lib/server/category-service";
import { getCatalogMotorcycles } from "@/lib/server/motorcycle-service";
import { JsonLd } from "@/components/shared/json-ld";
import {
  buildBreadcrumbJsonLd,
  buildCatalogCollectionJsonLd,
  toAbsoluteUrl,
} from "@/lib/seo";

const catalogMetadata: Metadata = {
  title: "Katalog Lengkap Aksesoris & Sparepart Motor",
  description:
    "Jelajahi katalog lengkap CR7 Racing: lampu depan LED, Bi-LED projector, SQL laser, handle rem CNC, frame slider, holder HP, dan relay set. Filter sesuai tipe motor Anda.",
  alternates: {
    canonical: "/products",
  },
  openGraph: {
    type: "website",
    url: toAbsoluteUrl("/products"),
    title: "Katalog Lengkap Aksesoris & Sparepart Motor | CR7 Racing",
    description:
      "Filter lampu LED motor, Bi-LED projector, dan aksesoris CNC CR7 Racing berdasarkan kategori & tipe motor.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Katalog Lengkap Aksesoris & Sparepart Motor | CR7 Racing",
    description:
      "Filter lampu LED motor, Bi-LED projector, dan aksesoris CNC CR7 Racing berdasarkan kategori & tipe motor.",
  },
};

export async function generateMetadata({
  searchParams,
}: PageProps<"/products">): Promise<Metadata> {
  const { category, q, bike } = await searchParams;
  if (q || bike || Array.isArray(category)) {
    return {
      ...catalogMetadata,
      robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
    };
  }

  if (!category) return catalogMetadata;

  const products = await getCatalogProducts();
  return {
    ...catalogMetadata,
    alternates: {
      canonical: products.some((product) => product.category === category)
        ? getCategoryPath(category)
        : "/products",
    },
  };
}

export default async function ProductsCatalogPage() {
  const [products, categories, motorcycles] = await Promise.all([
    getCatalogProducts(),
    getCatalogCategories(),
    getCatalogMotorcycles(),
  ]);

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Beranda", path: "/" },
    { name: "Katalog", path: "/products" },
  ]);
  const collectionJsonLd = buildCatalogCollectionJsonLd(products, {
    name: "Katalog Part & Aksesoris Motor CR7 Racing",
    path: "/products",
  });

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd data={[breadcrumbJsonLd, collectionJsonLd]} />
      {/* Breadcrumb */}
      <Breadcrumb className="mb-5">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Beranda</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Katalog</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* Page Heading */}
      <div className="mb-8 space-y-2 border-b border-border pb-6">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
          Indeks Produk Resmi CR7 Racing
        </p>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
          Katalog Part &amp; Aksesoris Motor
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Filter produk berdasarkan kategori, tipe motor, atau ketersediaan
          toko. Pilih produk untuk melihat pilihan varian, spesifikasi teknis,
          dan langsung checkout di Shopee atau TikTok Shop resmi kami.
        </p>
      </div>

      {categories.length > 0 && (
        <nav aria-label="Kategori produk" className="mb-6 flex flex-wrap gap-2">
          {categories.map((category) => (
            <Link
              key={category.slug}
              href={getCategoryPath(category.slug)}
              className="rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary hover:text-primary"
            >
              {category.shortName}
            </Link>
          ))}
        </nav>
      )}

      {/* Interactive Filterable Catalog */}
      <Suspense fallback={<FeaturedGrid products={products.slice(0, 12)} categories={categories} />}>
        <CatalogBrowser
          products={products}
          categories={categories}
          motorcycles={motorcycles}
        />
      </Suspense>
    </div>
  );
}
