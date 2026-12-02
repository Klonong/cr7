import { Prisma } from "@prisma/client";
import { MutationError } from "@/lib/server/mutation-error";
import { prisma } from "@/lib/server/prisma";
import type {
  AdminRole,
  AdminUserPublic,
  AdminUserRecord,
} from "@/interface/api";
import type { AdminUserRepository } from "@/interface/repository";

function mapAdminUser(row: {
  id: string;
  username: string;
  passwordHash: string;
  role: string;
  isActive: boolean;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}): AdminUserRecord {
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.passwordHash,
    role: (row.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "ADMIN") as AdminRole,
    isActive: row.isActive,
    tokenVersion: row.tokenVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAdminUserPublic(row: {
  id: string;
  username: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): AdminUserPublic {
  return {
    id: row.id,
    username: row.username,
    role: (row.role === "SUPER_ADMIN" ? "SUPER_ADMIN" : "ADMIN") as AdminRole,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function serializeAdminWrite<T>(write: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    // Lock before reading the active admins so two removals cannot pass together.
    await tx.$executeRaw`LOCK TABLE "admin_users" IN SHARE ROW EXCLUSIVE MODE`;
    return write(tx);
  });
}

async function requireAnotherActiveSuperAdmin(tx: Prisma.TransactionClient, id: string) {
  const other = await tx.adminUser.findFirst({
    where: { id: { not: id }, role: "SUPER_ADMIN", isActive: true },
    select: { id: true },
  });
  if (!other) {
    throw new MutationError("Minimal harus ada 1 akun Super Admin yang aktif di database.", 409);
  }
}

export const prismaAdminUserRepository: AdminUserRepository = {
  async findAllPublic(): Promise<AdminUserPublic[]> {
    const rows = await prisma.adminUser.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ createdAt: "asc" }],
    });
    return rows.map(mapAdminUserPublic);
  },

  async findByUsername(username: string): Promise<AdminUserRecord | null> {
    const normalized = username.trim().toLowerCase();
    if (!normalized) return null;
    const row = await prisma.adminUser.findUnique({
      where: { username: normalized },
    });
    return row ? mapAdminUser(row) : null;
  },

  async findById(id: string): Promise<AdminUserRecord | null> {
    const row = await prisma.adminUser.findUnique({ where: { id } });
    return row ? mapAdminUser(row) : null;
  },

  async create(input): Promise<AdminUserPublic> {
    const username = input.username.trim().toLowerCase();
    try {
      const created = await prisma.adminUser.create({
        data: {
          username,
          passwordHash: input.passwordHash,
          role: input.role,
          isActive: true,
        },
        select: {
          id: true,
          username: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      return mapAdminUserPublic(created);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new MutationError(`Username "${username}" sudah terdaftar.`, 409);
      }
      throw err;
    }
  },

  async update(id, input) {
    return serializeAdminWrite(async (tx) => {
      const target = await tx.adminUser.findUnique({ where: { id } });
      if (!target) return null;

      if (
        target.role === "SUPER_ADMIN" && target.isActive &&
        (input.isActive === false || input.role === "ADMIN")
      ) {
        await requireAnotherActiveSuperAdmin(tx, id);
      }

      const sessionsRevoked =
        Boolean(input.passwordHash) ||
        (input.role !== undefined && input.role !== target.role) ||
        (input.isActive !== undefined && input.isActive !== target.isActive);

      const updated = await tx.adminUser.update({
        where: { id },
        data: {
          ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
          ...(input.role ? { role: input.role } : {}),
          ...(typeof input.isActive === "boolean"
            ? { isActive: input.isActive }
            : {}),
          ...(sessionsRevoked
            ? { tokenVersion: { increment: 1 } }
            : {}),
        },
        select: {
          id: true,
          username: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          tokenVersion: true,
        },
      });
      return {
        user: mapAdminUserPublic(updated),
        tokenVersion: updated.tokenVersion,
        sessionsRevoked,
      };
    });
  },

  async delete(id) {
    return serializeAdminWrite(async (tx) => {
      const target = await tx.adminUser.findUnique({ where: { id } });
      if (!target) return null;
      if (target.role === "SUPER_ADMIN" && target.isActive) {
        await requireAnotherActiveSuperAdmin(tx, id);
      }
      await tx.adminUser.delete({ where: { id } });
      return { username: target.username };
    });
  },

  async ensureDefaultAdmin(
    username: string,
    passwordHash: string
  ): Promise<AdminUserRecord> {
    const normalized = username.trim().toLowerCase();
    const row = await prisma.adminUser.upsert({
      where: { username: normalized },
      update: {},
      create: {
        username: normalized,
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    return mapAdminUser(row);
  },

  async incrementTokenVersion(id: string): Promise<void> {
    await prisma.adminUser.updateMany({
      where: { id },
      data: { tokenVersion: { increment: 1 } },
    });
  },
};
