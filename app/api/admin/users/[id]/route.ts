import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  getSessionCookieOptions,
  requireAdminApiSession,
  signAdminJwt,
} from "@/lib/server/admin-auth";
import { adminUserRepository } from "@/lib/server/admin-user-repository";
import { logSecurityEvent } from "@/lib/server/audit-log";
import { getMutationError } from "@/lib/server/mutation-error";
import { hashPassword } from "@/lib/server/password";
import { getClientIp } from "@/lib/server/rate-limit";
import { validateAdminUserUpdate } from "@/lib/validation/admin-user";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/users/[id]">
) {
  const auth = await requireAdminApiSession({ request });
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const isSelf = auth.session.userId === id;
    const isSuperAdmin = auth.session.role === "SUPER_ADMIN";

    const body = await request.json();
    const validated = validateAdminUserUpdate(body);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const data = validated.data;

    // Regular ADMIN may only change their own password
    if (!isSuperAdmin) {
      if (!isSelf || data.role !== undefined || data.isActive !== undefined) {
        return NextResponse.json(
          { error: "Hanya Super Admin yang dapat mengelola akun admin lain." },
          { status: 403 }
        );
      }
    }

    if (isSelf && data.isActive === false) {
      return NextResponse.json(
        { error: "Anda tidak dapat menonaktifkan akun Anda sendiri." },
        { status: 400 }
      );
    }

    const passwordHash = data.password
      ? await hashPassword(data.password)
      : undefined;

    const updated = await adminUserRepository.update(id, {
      passwordHash,
      role: data.role,
      isActive: data.isActive,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Akun admin tidak ditemukan." },
        { status: 404 }
      );
    }

    const { user, tokenVersion, sessionsRevoked } = updated;
    logSecurityEvent({
      event: "ADMIN_USER_MUTATION",
      actor: auth.session.username,
      ip: getClientIp(request),
      target: id,
      detail: `action=update targetUser=${user.username}`,
    });

    const response = NextResponse.json({ user });

    if (isSelf && sessionsRevoked && user.isActive) {
      const { token, maxAge } = await signAdminJwt({
        userId: user.id,
        username: user.username,
        role: user.role,
        tokenVersion,
      });
      response.cookies.set(ADMIN_COOKIE_NAME, token, getSessionCookieOptions(maxAge));
    }

    return response;
  } catch (err) {
    const { message, status } = getMutationError(err, "Gagal memperbarui akun admin.");
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/admin/users/[id]">
) {
  const auth = await requireAdminApiSession({
    request,
    allowedRoles: ["SUPER_ADMIN"],
  });
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    if (auth.session.userId === id) {
      return NextResponse.json(
        { error: "Anda tidak dapat menghapus akun Anda sendiri." },
        { status: 400 }
      );
    }

    const target = await adminUserRepository.delete(id);
    if (!target) {
      return NextResponse.json(
        { error: "Akun admin tidak ditemukan." },
        { status: 404 }
      );
    }

    logSecurityEvent({
      event: "ADMIN_USER_MUTATION",
      actor: auth.session.username,
      ip: getClientIp(request),
      target: id,
      detail: `action=delete targetUser=${target.username}`,
    });

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    const { message, status } = getMutationError(err, "Gagal menghapus akun admin.");
    return NextResponse.json({ error: message }, { status });
  }
}
