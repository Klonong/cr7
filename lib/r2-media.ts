export const R2_MEDIA_PATH = "/media";

export function isR2ImageKey(key: string): boolean {
  return /^(?:products|home|general)\/\d{4}\/(?:0[1-9]|1[0-2])\/[a-z0-9]{1,16}-[a-f0-9]{12}-[a-z0-9-]{1,32}\.webp$/.test(
    key
  );
}
