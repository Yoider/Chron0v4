import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { User, UserRole, UserSession } from "@prisma/client";
import {
  signSessionToken,
  verifySignedSessionCookie,
  SESSION_TTL_DAYS,
} from "./sessionCookie";

const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export type SafeUser = {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "USER" | "VIEWER";
  isActive: boolean;
  createdAt: string;
};

export function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as SafeUser["role"],
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
  };
}

// ─── Password hashing (scrypt, compatible with bootstrap-admin.mjs) ───────────

export function hashPassword(raw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(raw, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(raw: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, storedHex] = parts;
  try {
    const derived = crypto.scryptSync(raw, salt, 64);
    const stored = Buffer.from(storedHex, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

// ─── Session management ──────────────────────────────────────────────────────

export async function createSession(
  userId: string,
  meta?: { userAgent?: string | null; ipAddress?: string | null }
): Promise<{ session: UserSession; cookieValue: string }> {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  const session = await prisma.userSession.create({
    data: {
      userId,
      token,
      expiresAt,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    },
  });

  const cookieValue = await signSessionToken(session.token);
  return { session, cookieValue };
}

export async function validateSessionCookieValue(
  cookieVal: string | null | undefined
): Promise<(UserSession & { user: User }) | null> {
  const rawToken = await verifySignedSessionCookie(cookieVal);
  if (!rawToken) return null;

  const session = await prisma.userSession.findUnique({
    where: { token: rawToken },
    include: { user: true },
  });

  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await prisma.userSession.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.user.isActive) return null;

  return session;
}

export async function deleteSessionByCookieValue(
  cookieVal: string | null | undefined
): Promise<void> {
  const rawToken = await verifySignedSessionCookie(cookieVal);
  if (!rawToken) return;
  await prisma.userSession.deleteMany({ where: { token: rawToken } }).catch(() => {});
}

// ─── User queries & admin management ──────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
}

export async function listSafeUsers(): Promise<SafeUser[]> {
  const rows = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(toSafeUser);
}

export async function createManagedUser(params: {
  email: string;
  password: string;
  name: string;
  role?: UserRole;
}): Promise<SafeUser> {
  const cleanEmail = params.email.toLowerCase().trim();
  const existing = await getUserByEmail(cleanEmail);
  if (existing) {
    throw new Error("Ya existe un usuario con ese correo electrónico");
  }
  const user = await prisma.user.create({
    data: {
      email: cleanEmail,
      passwordHash: hashPassword(params.password),
      name: params.name.trim(),
      role: params.role ?? "USER",
      isActive: true,
    },
  });
  return toSafeUser(user);
}

export async function updateOwnProfile(
  userId: string,
  params: {
    name?: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }
): Promise<SafeUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Usuario no encontrado");

  const data: { name?: string; email?: string; passwordHash?: string } = {};

  if (params.name && params.name.trim()) {
    data.name = params.name.trim();
  }

  if (params.email && params.email.toLowerCase().trim() !== user.email) {
    const cleanEmail = params.email.toLowerCase().trim();
    const taken = await getUserByEmail(cleanEmail);
    if (taken && taken.id !== user.id) {
      throw new Error("Ese correo ya está en uso por otro usuario");
    }
    data.email = cleanEmail;
  }

  if (params.newPassword && params.newPassword.trim()) {
    if (!params.currentPassword || !verifyPassword(params.currentPassword, user.passwordHash)) {
      throw new Error("La contraseña actual no es correcta");
    }
    if (params.newPassword.trim().length < 6) {
      throw new Error("La nueva contraseña debe tener al menos 6 caracteres");
    }
    data.passwordHash = hashPassword(params.newPassword.trim());
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });
  return toSafeUser(updated);
}

export async function updateManagedUser(
  adminId: string,
  params: {
    id: string;
    name?: string;
    role?: UserRole;
    isActive?: boolean;
    newPassword?: string;
  }
): Promise<SafeUser> {
  if (params.id === adminId && params.isActive === false) {
    throw new Error("No puedes desactivar tu propia cuenta de administrador");
  }

  const updated = await prisma.user.update({
    where: { id: params.id },
    data: {
      ...(params.name !== undefined ? { name: params.name.trim() } : {}),
      ...(params.role !== undefined ? { role: params.role } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      ...(params.newPassword && params.newPassword.trim().length >= 6
        ? { passwordHash: hashPassword(params.newPassword.trim()) }
        : {}),
    },
  });
  return toSafeUser(updated);
}
