import { cache, Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FeaturedGrid } from "@/components/catalog/featured-grid";
import { CatalogGridSkeleton } from "@/components/catalog/product-skeleton";
import { JsonLd } from "@/components/shared/json-ld";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { STORE_CONFIG } from "@/config/store";
import { getCategoryPath } from "@/lib/catalog-paths";
import {
  buildBreadcrumbJsonLd,
  buildCatalogCollectionJsonLd,
  summarizeDescription,
  toAbsoluteUrl,
} from "@/lib/seo";
import { getCatalogProducts } from "@/lib/server/catalog-service";
import { getCatalogCategories } from "@/lib/server/category-service";

type CategoryPageProps = PageProps<"/products/category/[slug]">;

const getCollection = cache(async (slug: string) => {
  const [categories, products] = await Promise.all([
    getCatalogCategories(),
    getCatalogProducts(),
  ]);
  const category = categories.find((item) => item.slug === slug);
  if (!category) notFound();

  return {
    category,
    products: products.filter((product) => product.category === category.slug),
  };
});

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { category, products } = await getCollection(slug);
  const path = getCategoryPath(category.slug);
  const description = summarizeDescription(category.description);

  return {
    title: category.name,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "id_ID",
      siteName: STORE_CONFIG.brandName,
      url: toAbsoluteUrl(path),
      title: `${category.name} | CR7 Racing`,
      description,
    },
    twitter: { card: "summary_large_image", title: category.name, description },
    ...(products.length === 0
      ? { robots: { index: false, follow: true, googleBot: { index: false, follow: true } } }
      : {}),
  };
}

async function CategoryContent({ params }: Pick<CategoryPageProps, "params">) {
  const { slug } = await params;
  const { category, products } = await getCollection(slug);
  const collection = { name: category.name, path: getCategoryPath(category.slug) };

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd data={[
        buildBreadcrumbJsonLd([
          { name: "Beranda", path: "/" },
          { name: "Katalog", path: "/products" },
          collection,
        ]),
        buildCatalogCollectionJsonLd(products, collection),
      ]} />
      <Breadcrumb className="mb-5">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Beranda</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/products" />}>Katalog</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{category.shortName}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-8 space-y-2 border-b border-border pb-6">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{category.name}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{category.description}</p>
        {products.length > 0 && (
          <Link
            href={`/products?category=${encodeURIComponent(category.slug)}`}
            className="inline-flex text-sm font-semibold text-primary hover:underline"
          >
            Filter produk dalam kategori ini
          </Link>
        )}
      </header>

      <FeaturedGrid products={products} categories={[category]} />
    </div>
  );
}

export default function CategoryPage({ params }: CategoryPageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-[1320px] px-4 py-8">
          <CatalogGridSkeleton count={4} />
        </div>
      }
    >
      <CategoryContent params={params} />
    </Suspense>
  );
}
