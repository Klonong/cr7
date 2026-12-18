export function getCategoryPath(slug: string): string {
  return `/products/category/${encodeURIComponent(slug)}`;
}
