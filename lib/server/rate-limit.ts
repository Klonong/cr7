import { createHash } from "node:crypto";
import { isIP } from "node:net";
import type { RateLimitResult } from "@/interface/api";
import { prisma } from "@/lib/server/prisma";

const CLEANUP_INTERVAL_MS = 60_000;
const CLEANUP_BATCH_SIZE = 1000;
let nextCleanupAt = 0;

export class RateLimitUnavailableError extends Error {}

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

// Keep the shared table bounded without locking rows used by another request.
async function pruneExpiredBuckets() {
  const now = Date.now();
  if (now < nextCleanupAt) return;
  nextCleanupAt = now + CLEANUP_INTERVAL_MS;

  const removed = await prisma.$executeRaw`
    DELETE FROM "admin_rate_limits"
    WHERE "key" IN (
      SELECT "key" FROM "admin_rate_limits"
      WHERE "expires_at" <= statement_timestamp()
      ORDER BY "expires_at" LIMIT ${CLEANUP_BATCH_SIZE} FOR UPDATE SKIP LOCKED
    )
  `;
  if (removed === CLEANUP_BATCH_SIZE) nextCleanupAt = Date.now() + 1000;
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  try {
    await pruneExpiredBuckets();
    const [bucket] = await prisma.$queryRaw<
      { hits: number; retryAfterSeconds: number }[]
    >`
      INSERT INTO "admin_rate_limits" AS bucket ("key", "hits", "expires_at")
      VALUES (${hashKey(key)}, 1, statement_timestamp() + ${windowMs} * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "hits" = CASE WHEN bucket."expires_at" <= statement_timestamp() THEN 1
                      ELSE LEAST(bucket."hits" + 1, ${limit + 1}) END,
        "expires_at" = CASE WHEN bucket."expires_at" <= statement_timestamp()
                            THEN EXCLUDED."expires_at" ELSE bucket."expires_at" END
      RETURNING "hits",
        GREATEST(1, CEIL(EXTRACT(EPOCH FROM "expires_at" - statement_timestamp())))::int
          AS "retryAfterSeconds"
    `;
    const allowed = bucket.hits <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - bucket.hits),
      retryAfterSeconds: allowed ? 0 : bucket.retryAfterSeconds,
    };
  } catch (cause) {
    throw new RateLimitUnavailableError("Rate limit storage is unavailable.", { cause });
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  try {
    await prisma.adminRateLimit.deleteMany({ where: { key: hashKey(key) } });
  } catch (cause) {
    throw new RateLimitUnavailableError("Rate limit storage is unavailable.", { cause });
  }
}

export function getClientIp(request: Request): string {
  // The ingress must overwrite this header. Ordinary forwarding headers
  // are not trusted when running behind an unconfigured self-hosted proxy.
  const header = process.env.VERCEL === "1"
    ? "x-forwarded-for"
    : process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!header || !/^[a-z0-9-]+$/.test(header)) return "unknown";

  const value = request.headers.get(header)?.trim() ?? "";
  const version = isIP(value);
  if (version === 4) return value;
  if (version === 6) return new URL(`http://[${value}]/`).hostname;
  return "unknown";
}
