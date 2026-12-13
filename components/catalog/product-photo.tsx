import Image, { type ImageProps } from "next/image";

const r2Origin = process.env.NEXT_PUBLIC_R2_IMAGE_ORIGIN;

function isR2Photo(src: ImageProps["src"]): boolean {
  if (!r2Origin || typeof src !== "string") return false;

  try {
    const url = new URL(src);
    return url.protocol === "https:" && url.origin === r2Origin;
  } catch {
    return false;
  }
}

export function ProductPhoto({ src, alt, ...props }: ImageProps) {
  return <Image {...props} src={src} alt={alt} unoptimized={isR2Photo(src)} />;
}
