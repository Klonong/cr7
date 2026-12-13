import { readR2MediaImage, R2_IMAGE_CACHE_CONTROL } from "@/lib/server/r2-storage";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const { key } = await params;
  try {
    const image = await readR2MediaImage(key.join("/"), request.signal);
    if (image === null) return new Response(null, { status: 404 });

    return new Response(image, {
      headers: {
        "Cache-Control": R2_IMAGE_CACHE_CONTROL,
        "Content-Type": "image/webp",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
