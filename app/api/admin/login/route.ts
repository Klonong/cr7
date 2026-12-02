import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  findAdminForLogin,
  getSessionCookieOptions,
  rejectInvalidAdminOrigin,
  signAdminJwt,
  verifyAdminCredentials,
} from "@/lib/server/admin-auth";
import { logSecurityEvent } from "@/lib/server/audit-log";
import {
  checkRateLimit,
  getClientIp,
  RateLimitUnavailableError,
  resetRateLimit,
} from "@/lib/server/rate-limit";
import { boundedRequestBody, RequestBodyTooLargeError } from "@/lib/server/request-body";

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_MAX_ATTEMPTS_PER_IP = 40;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_BODY_BYTES = 4096;

export async function POST(request: Request) {
  const originError = rejectInvalidAdminOrigin(request);
  if (originError) return originError;

  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return NextResponse.json({ error: "Permintaan login harus berupa JSON." }, { status: 415 });
  }

  const ip = getClientIp(request);

  try {
    const body = (await boundedRequestBody(request, MAX_LOGIN_BODY_BYTES).json()) as {
      username?: unknown;
      password?: unknown;
    } | null;

    const username =
      typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password =
      typeof body?.password === "string" ? body.password : "";

    if (!username || username.length > 64 || !password || password.length > 128) {
      return NextResponse.json(
        { error: "Username atau password tidak valid." },
        { status: 400 }
      );
    }

    const ipRate = ip === "unknown" ? null : await checkRateLimit(
      `login:ip:${ip}`,
      LOGIN_MAX_ATTEMPTS_PER_IP,
      LOGIN_WINDOW_MS
    );
    const user = ipRate && !ipRate.allowed ? null : await findAdminForLogin(username);
    // Unknown usernames share a fixed set of buckets so requests cannot
    // create an unbounded number of database rows with invented usernames.
    const rateKey = user
      ? `login:account:${user.id}`
      : `login:unknown:${createHash("sha256").update(username).digest("hex").slice(0, 2)}`;
    const rate = ipRate && !ipRate.allowed ? ipRate : await checkRateLimit(
      rateKey,
      LOGIN_MAX_ATTEMPTS,
      LOGIN_WINDOW_MS
    );
    if (!rate.allowed) {
      logSecurityEvent({
        event: "AUTH_LOGIN_RATE_LIMITED",
        actor: username,
        ip,
        detail: `retryAfter=${rate.retryAfterSeconds}s`,
      });
      return NextResponse.json(
        {
          error:
            "Terlalu banyak percobaan login gagal. Coba kembali dalam beberapa menit.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const session = await verifyAdminCredentials(user, password);
    if (!session) {
      logSecurityEvent({
        event: "AUTH_LOGIN_FAILED",
        actor: username,
        ip,
      });
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    const { token, expiresAt, maxAge } = await signAdminJwt(session);
    await resetRateLimit(rateKey);

    logSecurityEvent({
      event: "AUTH_LOGIN_SUCCESS",
      actor: session.username,
      ip,
      detail: `role=${session.role}`,
    });

    const response = NextResponse.json({
      ok: true,
      username: session.username,
      role: session.role,
      expiresAt,
    });
    response.cookies.set(
      ADMIN_COOKIE_NAME,
      token,
      getSessionCookieOptions(maxAge)
    );
    return response;
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Permintaan login terlalu besar." }, { status: 413 });
    }
    if (err instanceof SyntaxError) {
      return NextResponse.json({ error: "Data login tidak valid." }, { status: 400 });
    }
    if (
      err instanceof RateLimitUnavailableError ||
      (err instanceof Error && err.message === "DATABASE_NOT_READY")
    ) {
      return NextResponse.json(
        { error: "Layanan login admin belum tersedia. Coba lagi nanti." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Gagal memproses permintaan login." },
      { status: 500 }
    );
  }
}
