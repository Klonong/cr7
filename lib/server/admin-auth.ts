import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { connection, NextResponse } from "next/server";
import { adminUserRepository } from "@/lib/server/admin-user-repository";
import { logSecurityEvent } from "@/lib/server/audit-log";
import { isLegacyDemoPassword, verifyPassword } from "@/lib/server/password";
import {
  isDatabaseUnavailableError,
  isPrismaConfigured,
} from "@/lib/server/prisma";
import { getClientIp } from "@/lib/server/rate-limit";
import type { AdminJwtPayload, AdminRole, AdminSession, AdminUserRecord } from "@/interface/api";

export const ADMIN_COOKIE_NAME = "cr7_admin_token";

const JWT_ISSUER = "cr7-racing";
const JWT_AUDIENCE = "cr7-racing-admin";
const DEFAULT_TTL_SECONDS = 60 * 60 * 2; // 2 hours
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const LEGACY_JWT_SECRET_SHA256 =
  "2f72e252eaf3913ee83caca6ad8779636536eaea81f593e62ffee0bcb6cf382a";
const DUMMY_PASSWORD_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  const isProd = process.env.NODE_ENV === "production";

  if (
    !secret ||
    secret.length < 32 ||
    crypto.createHash("sha256").update(secret).digest("hex") ===
      LEGACY_JWT_SECRET_SHA256
  ) {
    if (isProd) {
      throw new Error(
        "JWT_SECRET must be a unique secret of at least 32 characters in production."
      );
    }
    return new TextEncoder().encode(DEV_EPHEMERAL_SECRET);
  }

  return new TextEncoder().encode(secret);
}

function getJwtTtlSeconds(): number {
  const raw = (process.env.JWT_EXPIRES_IN || "2h").trim().toLowerCase();
  const match = raw.match(/^(\d+)([smhd])?$/);
  if (!match) return DEFAULT_TTL_SECONDS;
  const amount = Number(match[1]);
  const unit = match[2] || "s";
  if (!Number.isFinite(amount) || amount <= 0) return DEFAULT_TTL_SECONDS;
  const seconds =
    unit === "m"
      ? amount * 60
      : unit === "h"
        ? amount * 3600
        : unit === "d"
          ? amount * 86400
          : amount;
  return Math.min(seconds, 86400);
}

/**
 * Signs an RFC 7519 HS256 JWT containing database AdminUser identity, role, and tokenVersion.
 */
export async function signAdminJwt(
  session: AdminSession
): Promise<{ token: string; expiresAt: string; maxAge: number }> {
  const maxAge = getJwtTtlSeconds();
  const expiresAt = new Date(Date.now() + maxAge * 1000).toISOString();

  const token = await new SignJWT({
    username: session.username,
    role: session.role,
    ver: session.tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(session.userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(getJwtSecretBytes());

  return { token, expiresAt, maxAge };
}

/**
 * Verifies HS256 JWT signature, issuer, audience, expiry, AND checks
 * PostgreSQL `admin_users` (`isActive` + `tokenVersion`) on every request.
 */
export async function verifyAdminJwt(
  token: string | undefined | null
): Promise<AdminSession | null> {
  if (!token || !isPrismaConfigured()) return null;

  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    const claims = payload as unknown as Partial<AdminJwtPayload>;
    if (!claims.sub || !claims.username || typeof claims.ver !== "number") {
      return null;
    }

    const user = await adminUserRepository.findById(String(claims.sub));
    if (!user || !user.isActive || user.tokenVersion !== claims.ver) {
      return null;
    }

    return {
      userId: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
  } catch {
    return null;
  }
}

export async function findAdminForLogin(username: string): Promise<AdminUserRecord | null> {
  if (!isPrismaConfigured()) {
    throw new Error("DATABASE_NOT_READY");
  }
  try {
    return await adminUserRepository.findByUsername(username);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      throw new Error("DATABASE_NOT_READY");
    }
    throw err;
  }
}

export async function verifyAdminCredentials(
  user: AdminUserRecord | null,
  password: string
): Promise<AdminSession | null> {
  const valid = await verifyPassword(
    password,
    user?.isActive ? user.passwordHash : DUMMY_PASSWORD_HASH
  );
  if (!user?.isActive || !valid || isLegacyDemoPassword(password)) return null;

  return {
    userId: user.id,
    username: user.username,
    role: user.role,
    tokenVersion: user.tokenVersion,
  };
}

/**
 * Revokes all active JWTs for the given database admin user by incrementing `tokenVersion`.
 */
export async function revokeAdminSessions(userId: string): Promise<void> {
  if (!userId || !isPrismaConfigured()) return;
  try {
    await adminUserRepository.incrementTokenVersion(userId);
  } catch (err) {
    if (!isDatabaseUnavailableError(err)) {
      throw err;
    }
  }
}

export function rejectInvalidAdminOrigin(request: Request): NextResponse | null {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return null;

  const target = new URL(request.url);
  const host = request.headers.get("host") ?? target.host;
  if (request.headers.get("origin") === `${target.protocol}//${host.toLowerCase()}`) {
    return null;
  }

  logSecurityEvent({
    event: "CSRF_ORIGIN_BLOCKED",
    ip: getClientIp(request),
    detail: `${request.method} ${target.pathname}`,
  });
  return NextResponse.json(
    { error: "Permintaan ditolak (Origin tidak valid)." },
    { status: 403 }
  );
}

async function getBearerAdminSession(authorization: string | null) {
  if (!authorization?.toLowerCase().startsWith("bearer ")) return null;
  return verifyAdminJwt(authorization.slice(7).trim());
}

async function getCookieAdminSession() {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminJwt(cookieToken);
}

export async function getAdminSession(): Promise<AdminSession | null> {
  await connection();
  const headerStore = await headers();
  return (
    (await getBearerAdminSession(headerStore.get("authorization"))) ??
    (await getCookieAdminSession())
  );
}

export async function getAdminRequestSession(request: Request): Promise<
  | { session: AdminSession | null; response?: never }
  | { session?: never; response: NextResponse }
> {
  const bearerSession = await getBearerAdminSession(request.headers.get("authorization"));
  if (bearerSession) return { session: bearerSession };

  const response = rejectInvalidAdminOrigin(request);
  if (response) return { response };
  return { session: await getCookieAdminSession() };
}

export async function requireAdminApiSession(options?: {
  request?: Request;
  allowedRoles?: AdminRole[];
}): Promise<
  | { session: AdminSession; response?: never }
  | { session?: never; response: NextResponse }
> {
  const auth = options?.request
    ? await getAdminRequestSession(options.request)
    : { session: await getAdminSession(), response: undefined };
  if (auth.response) return { response: auth.response };
  const session = auth.session;
  if (!session) {
    return {
      response: NextResponse.json(
        { error: "Sesi tidak valid atau telah berakhir. Silakan login kembali." },
        { status: 401 }
      ),
    };
  }

  if (
    options?.allowedRoles &&
    options.allowedRoles.length > 0 &&
    !options.allowedRoles.includes(session.role)
  ) {
    logSecurityEvent({
      event: "AUTH_FORBIDDEN_ROLE",
      actor: session.username,
      ip: options.request ? getClientIp(options.request) : undefined,
      detail: `role=${session.role}`,
    });
    return {
      response: NextResponse.json(
        { error: "Anda tidak memiliki izin untuk aksi ini." },
        { status: 403 }
      ),
    };
  }

  return { session };
}

export function getSessionCookieOptions(maxAge = getJwtTtlSeconds()) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
