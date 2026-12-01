"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  KeyRound,
  Plus,
  Shield,
  User as UserIcon,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { sound } from "@/lib/audio";
import type { AuthUser, AuthUserRole } from "@/types";
import { ClientModal } from "@/components/clients/ClientUiPrimitives";

interface AccountTeamModalProps {
  open: boolean;
  currentUser: AuthUser;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
}

export const AccountTeamModal: React.FC<AccountTeamModalProps> = ({
  open,
  currentUser,
  onClose,
  onUserUpdated,
}) => {
  const [tab, setTab] = useState<"account" | "team">("account");

  // Account edit form
  const [name, setName] = useState(currentUser.name);
  const [email, setEmail] = useState(currentUser.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingMe, setSavingMe] = useState(false);
  const [meMessage, setMeMessage] = useState<string | null>(null);
  const [meError, setMeError] = useState<string | null>(null);

  // Admin team list
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<AuthUserRole>("USER");
  const [creatingUser, setCreatingUser] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamMsg, setTeamMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || currentUser.role !== "ADMIN") return;
    let active = true;
    void fetch("/api/users")
      .then((res) => res.json())
      .then((json) => {
        if (active && json.success) {
          setUsers(json.users ?? []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, currentUser.role]);

  const refreshUsers = async () => {
    const res = await fetch("/api/users");
    const json = await res.json();
    if (json.success) {
      setUsers(json.users ?? []);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingMe) return;
    setSavingMe(true);
    setMeError(null);
    setMeMessage(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          ...(newPassword.trim()
            ? { currentPassword, newPassword: newPassword.trim() }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo actualizar tu perfil");
      }
      sound.playHabitComplete();
      onUserUpdated(json.user);
      setCurrentPassword("");
      setNewPassword("");
      setMeMessage("Datos actualizados correctamente.");
    } catch (err) {
      setMeError(err instanceof Error ? err.message : "Error actualizando perfil");
    } finally {
      setSavingMe(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingUser) return;
    setCreatingUser(true);
    setTeamError(null);
    setTeamMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword,
          role: newUserRole,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo crear el usuario");
      }
      sound.playHabitComplete();
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserRole("USER");
      setTeamMsg(`Cuenta creada para ${json.user.email}.`);
      await refreshUsers();
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : "Error creando usuario");
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (target: AuthUser) => {
    setTeamError(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id, isActive: !target.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo cambiar el estado");
      }
      sound.playClick();
      await refreshUsers();
    } catch (err) {
      setTeamError(err instanceof Error ? err.message : "Error actualizando usuario");
    }
  };

  return (
    <ClientModal
      open={open}
      onClose={onClose}
      title="Sesión y Equipo Chron_0V4"
      subtitle={`${currentUser.name} · ${currentUser.email}`}
      size="lg"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="inline-flex items-center gap-1 bg-[#0d0c16] border border-[#2d2848] rounded-sm p-1">
          <button
            type="button"
            onClick={() => setTab("account")}
            className={`px-3 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "account"
                ? "bg-[#16272e] border border-cyan-500/60 text-cyan-200"
                : "text-purple-300/75 hover:text-white"
            }`}
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span>Mi Cuenta</span>
          </button>

          {currentUser.role === "ADMIN" && (
            <button
              type="button"
              onClick={() => setTab("team")}
              className={`px-3 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer ${
                tab === "team"
                  ? "bg-[#23193d] border border-purple-400/60 text-white"
                  : "text-purple-300/75 hover:text-white"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Usuarios ({users.length})</span>
            </button>
          )}
        </div>

        {tab === "account" ? (
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div className="px-3 py-2 rounded-sm bg-[#151326] border border-[#2f294f] flex items-center justify-between text-[11px] font-mono">
              <span className="text-purple-200 inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Rol actual: <strong className="text-white">{currentUser.role}</strong>
              </span>
              <span className="text-purple-300/70">Sesión activa en PostgreSQL</span>
            </div>

            {meError && (
              <div className="px-3 py-2 rounded-sm bg-rose-950/50 border border-rose-500/50 text-xs font-mono text-rose-200">
                {meError}
              </div>
            )}
            {meMessage && (
              <div className="px-3 py-2 rounded-sm bg-emerald-950/50 border border-emerald-500/50 text-xs font-mono text-emerald-200">
                {meMessage}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Nombre
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-1.5 text-xs font-chat text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-[#26223d] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Contraseña actual (para cambiar clave)
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Nueva contraseña (mín. 6)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Opcional"
                  className="w-full bg-[#0d0c16] border border-[#322d4d] rounded-sm px-3 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingMe}
                className="px-4 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingMe ? "Guardando..." : "Guardar cambios"}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {teamError && (
              <div className="px-3 py-2 rounded-sm bg-rose-950/50 border border-rose-500/50 text-xs font-mono text-rose-200">
                {teamError}
              </div>
            )}
            {teamMsg && (
              <div className="px-3 py-2 rounded-sm bg-emerald-950/50 border border-emerald-500/50 text-xs font-mono text-emerald-200">
                {teamMsg}
              </div>
            )}

            {/* Create new collaborator account */}
            <form
              onSubmit={handleCreateUser}
              className="bg-[#0e0d18] border border-[#2d2848] rounded-md p-3.5 space-y-3"
            >
              <p className="font-silk text-[10px] text-cyan-200 uppercase">
                + Crear cuenta de usuario para compartir clientes
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nombre (ej: Laura)"
                  className="bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none focus:border-cyan-400"
                />
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Correo (ej: laura@chron0v4.local)"
                  className="bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                />
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-purple-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Contraseña (mín. 6)"
                    className="w-full bg-[#141322] border border-[#322d4d] rounded-sm pl-8 pr-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as AuthUserRole)}
                  className="bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                >
                  <option value="USER">Usuario (solo sus clientes / compartidos)</option>
                  <option value="VIEWER">Lector global</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-3 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{creatingUser ? "Creando..." : "Crear usuario"}</span>
                </button>
              </div>
            </form>

            {/* User List */}
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {users.map((u) => (
                <div
                  key={u.id}
                  className={`border rounded-sm px-3 py-2 flex items-center justify-between gap-2 ${
                    u.isActive
                      ? "bg-[#141322] border-[#312b4f]"
                      : "bg-[#110f1a] border-[#241f38] opacity-60"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-silk text-[11px] text-white truncate">
                        {u.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-sm border bg-[#0d0c16] border-[#342e52] font-mono text-[9px] text-cyan-300">
                        {u.role}
                      </span>
                    </div>
                    <p className="font-mono text-[10px] text-purple-300/75 truncate">
                      {u.email}
                    </p>
                  </div>

                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => void handleToggleUserActive(u)}
                      className={`px-2 py-1 rounded-sm border font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer ${
                        u.isActive
                          ? "bg-[#1f121b] border-rose-500/40 text-rose-200 hover:border-rose-400"
                          : "bg-[#0f221b] border-emerald-500/40 text-emerald-200 hover:border-emerald-400"
                      }`}
                    >
                      {u.isActive ? (
                        <>
                          <UserX className="w-3 h-3" />
                          <span>Desactivar</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3 h-3" />
                          <span>Activar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ClientModal>
  );
};
