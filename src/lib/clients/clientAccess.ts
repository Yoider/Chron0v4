import { NextResponse } from "next/server";
import type { ClientAccessRole, User } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type EffectiveClientRole = ClientAccessRole; // "OWNER" | "EDITOR" | "VIEWER"

/**
 * Resolves a registered user's access level for a given Client.
 * - Client owner -> OWNER
 * - Explicit ClientUserAccess row -> its role (OWNER | EDITOR | VIEWER)
 * - Legacy unowned row (ownerId === null) when user is ADMIN -> OWNER
 */
export async function getClientPermission(
  user: Pick<User, "id" | "role">,
  clientId: string
): Promise<EffectiveClientRole | null> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      ownerId: true,
      userAccesses: {
        where: { userId: user.id },
        select: { role: true },
        take: 1,
      },
    },
  });

  if (!client) return null;
  if (client.ownerId === user.id) return "OWNER";
  if (client.userAccesses[0]) return client.userAccesses[0].role;
  if (user.role === "ADMIN" && client.ownerId === null) return "OWNER";
  return null;
}

export async function requireClientAccess(
  user: Pick<User, "id" | "role">,
  clientId: string,
  required: "READ" | "WRITE" | "OWNER" = "READ"
): Promise<EffectiveClientRole> {
  const role = await getClientPermission(user, clientId);
  if (!role) {
    throw NextResponse.json(
      { success: false, error: "No tienes acceso a este cliente" },
      { status: 403 }
    );
  }
  if (required === "WRITE" && role === "VIEWER") {
    throw NextResponse.json(
      { success: false, error: "Tu acceso a este cliente es de solo lectura" },
      { status: 403 }
    );
  }
  if (required === "OWNER" && role !== "OWNER" && user.role !== "ADMIN") {
    throw NextResponse.json(
      { success: false, error: "Solo el propietario del cliente puede realizar esta acción" },
      { status: 403 }
    );
  }
  return role;
}

// ─── User-to-User Client Sharing Service ─────────────────────────────────────

export async function listClientUserAccesses(clientId: string) {
  const [client, rows] = await Promise.all([
    prisma.client.findUnique({
      where: { id: clientId },
      select: {
        owner: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
    }),
    prisma.clientUserAccess.findMany({
      where: { clientId },
      include: {
        user: {
          select: { id: true, name: true, email: true, isActive: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return {
    owner: client?.owner ?? null,
    sharedUsers: rows.map((r) => ({
      id: r.id,
      clientId: r.clientId,
      userId: r.userId,
      role: r.role,
      createdAt: r.createdAt.toISOString(),
      user: r.user,
    })),
  };
}

export async function shareClientWithUser(params: {
  clientId: string;
  userIdOrEmail: string;
  role: "EDITOR" | "VIEWER";
}) {
  const lookup = params.userIdOrEmail.trim();
  const targetUser = await prisma.user.findFirst({
    where: lookup.includes("@")
      ? { email: lookup.toLowerCase(), isActive: true }
      : { id: lookup, isActive: true },
    select: { id: true, name: true, email: true },
  });

  if (!targetUser) {
    throw new Error("Usuario no encontrado o desactivado");
  }

  const client = await prisma.client.findUnique({
    where: { id: params.clientId },
    select: { ownerId: true },
  });
  if (!client) {
    throw new Error("Cliente no encontrado");
  }
  if (client.ownerId === targetUser.id) {
    throw new Error("Este usuario ya es el propietario del cliente");
  }

  const access = await prisma.clientUserAccess.upsert({
    where: {
      clientId_userId: {
        clientId: params.clientId,
        userId: targetUser.id,
      },
    },
    update: { role: params.role },
    create: {
      clientId: params.clientId,
      userId: targetUser.id,
      role: params.role,
    },
    include: {
      user: { select: { id: true, name: true, email: true, isActive: true } },
    },
  });

  return {
    id: access.id,
    clientId: access.clientId,
    userId: access.userId,
    role: access.role,
    createdAt: access.createdAt.toISOString(),
    user: access.user,
  };
}

export async function updateClientUserAccessRole(params: {
  clientId: string;
  accessId: string;
  role: "EDITOR" | "VIEWER";
}) {
  const existing = await prisma.clientUserAccess.findFirst({
    where: { id: params.accessId, clientId: params.clientId },
  });
  if (!existing) {
    throw new Error("Acceso de usuario no encontrado");
  }
  return prisma.clientUserAccess.update({
    where: { id: existing.id },
    data: { role: params.role },
  });
}

export async function revokeClientUserAccess(params: {
  clientId: string;
  accessId: string;
}) {
  await prisma.clientUserAccess.deleteMany({
    where: { id: params.accessId, clientId: params.clientId },
  });
}
