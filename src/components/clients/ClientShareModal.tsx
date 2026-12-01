"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Link2,
  Pause,
  Play,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { sound } from "@/lib/audio";
import type {
  AuthUser,
  ClientShareAccess,
  ClientUserAccess,
  CollaboratorRole,
} from "@/types";
import { ClientModal } from "./ClientUiPrimitives";

interface ClientShareModalProps {
  open: boolean;
  clientId: string;
  clientName: string;
  onClose: () => void;
}

const ShareModalContent: React.FC<{
  clientId: string;
  clientName: string;
}> = ({ clientId }) => {
  const [section, setSection] = useState<"users" | "links">("users");

  // Team user sharing state
  const [availableUsers, setAvailableUsers] = useState<AuthUser[]>([]);
  const [ownerInfo, setOwnerInfo] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);
  const [userAccesses, setUserAccesses] = useState<ClientUserAccess[]>([]);
  const [selectedUserEmail, setSelectedUserEmail] = useState("");
  const [userShareRole, setUserShareRole] = useState<"EDITOR" | "VIEWER">("EDITOR");
  const [savingUserShare, setSavingUserShare] = useState(false);

  // External PIN links state
  const [accesses, setAccesses] = useState<ClientShareAccess[]>([]);
  const [loading, setLoading] = useState(false);
  const [collaboratorName, setCollaboratorName] = useState("Compañera");
  const [role, setRole] = useState<CollaboratorRole>("EDITOR");
  const [pin, setPin] = useState("");
  const [showPricing, setShowPricing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAccesses = async () => {
    setErrorMsg(null);
    try {
      const [shareRes, usersRes] = await Promise.all([
        fetch(`/api/clients/${clientId}/share`),
        fetch("/api/users"),
      ]);
      const [shareJson, usersJson] = await Promise.all([
        shareRes.json(),
        usersRes.json(),
      ]);
      if (shareJson.success) {
        setAccesses(shareJson.data ?? []);
        setOwnerInfo(shareJson.owner ?? null);
        setUserAccesses(shareJson.userAccesses ?? []);
      }
      if (usersJson.success) {
        setAvailableUsers(usersJson.users ?? []);
      }
    } catch {
      setErrorMsg("No se pudieron cargar los accesos compartidos");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch(`/api/clients/${clientId}/share`).then((r) => r.json()),
      fetch("/api/users").then((r) => r.json()),
    ])
      .then(([shareJson, usersJson]) => {
        if (!active) return;
        if (shareJson.success) {
          setAccesses(shareJson.data ?? []);
          setOwnerInfo(shareJson.owner ?? null);
          setUserAccesses(shareJson.userAccesses ?? []);
        }
        if (usersJson.success) {
          setAvailableUsers(usersJson.users ?? []);
        }
      })
      .catch(() => {
        if (active) setErrorMsg("No se pudieron cargar los accesos compartidos");
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  const handleShareWithUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserEmail.trim() || savingUserShare) return;
    setSavingUserShare(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "user",
          userIdOrEmail: selectedUserEmail.trim(),
          role: userShareRole,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo compartir con el usuario");
      }
      sound.playHabitComplete();
      setSelectedUserEmail("");
      await loadAccesses();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error compartiendo con usuario"
      );
    } finally {
      setSavingUserShare(false);
    }
  };

  const handleToggleUserRole = async (item: ClientUserAccess) => {
    setErrorMsg(null);
    try {
      const nextRole = item.role === "EDITOR" ? "VIEWER" : "EDITOR";
      const res = await fetch(`/api/clients/${clientId}/share`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "user",
          accessId: item.id,
          role: nextRole,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo actualizar permisos");
      }
      sound.playClick();
      await loadAccesses();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error actualizando permisos"
      );
    }
  };

  const handleRevokeUserAccess = async (accessId: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/clients/${clientId}/share?userAccessId=${encodeURIComponent(accessId)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo quitar el acceso");
      }
      sound.playClick();
      await loadAccesses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Error quitando acceso");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collaboratorName.trim() || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collaboratorName: collaboratorName.trim(),
          role,
          pin: pin.trim() || undefined,
          showPricing,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "No se pudo generar el enlace");
      }
      sound.playHabitComplete();
      setPin("");
      await loadAccesses();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Error creando enlace compartido"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: ClientShareAccess) => {
    try {
      const res = await fetch(`/api/clients/${clientId}/share`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      const json = await res.json();
      if (json.success) {
        sound.playClick();
        await loadAccesses();
      }
    } catch {
      setErrorMsg("No se pudo actualizar el acceso");
    }
  };

  const handleTogglePricing = async (item: ClientShareAccess) => {
    try {
      const res = await fetch(`/api/clients/${clientId}/share`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, showPricing: !item.showPricing }),
      });
      const json = await res.json();
      if (json.success) {
        sound.playClick();
        await loadAccesses();
      }
    } catch {
      setErrorMsg("No se pudo actualizar la privacidad");
    }
  };

  const handleDelete = async (shareId: string) => {
    try {
      const res = await fetch(
        `/api/clients/${clientId}/share?shareId=${encodeURIComponent(shareId)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (json.success) {
        sound.playClick();
        await loadAccesses();
      }
    } catch {
      setErrorMsg("No se pudo eliminar el enlace");
    }
  };

  const handleCopy = async (item: ClientShareAccess) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/share/${item.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(item.id);
      sound.playClick();
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 2000);
    } catch {
      setErrorMsg("Copia manualmente: " + url);
    }
  };

  const shareableCandidates = availableUsers.filter(
    (u) =>
      u.isActive &&
      u.id !== ownerInfo?.id &&
      !userAccesses.some((a) => a.userId === u.id)
  );

  return (
    <div className="space-y-4">
      {/* Mode Switcher: Usuarios de Chron_0V4 vs Enlaces PIN */}
      <div className="inline-flex items-center gap-1 bg-[#0d0c16] border border-[#2d2848] rounded-sm p-1">
        <button
          type="button"
          onClick={() => setSection("users")}
          className={`px-3 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer ${
            section === "users"
              ? "bg-[#16272e] border border-cyan-500/60 text-cyan-200"
              : "text-purple-300/75 hover:text-white"
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Usuarios ({userAccesses.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSection("links")}
          className={`px-3 py-1 rounded-sm font-silk text-[10px] inline-flex items-center gap-1.5 cursor-pointer ${
            section === "links"
              ? "bg-[#23193d] border border-purple-400/60 text-white"
              : "text-purple-300/75 hover:text-white"
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>Enlaces PIN ({accesses.length})</span>
        </button>
      </div>

      {errorMsg && (
        <div className="px-3 py-2 rounded-sm bg-rose-950/50 border border-rose-500/50 text-[11px] font-mono text-rose-200">
          {errorMsg}
        </div>
      )}

      {section === "users" ? (
        <div className="space-y-3.5">
          <div className="px-3 py-2 rounded-sm bg-[#151326] border border-[#2f294f] text-[11px] font-chat text-purple-200/85 flex items-start gap-2">
            <Shield className="w-4 h-4 text-emerald-300 flex-shrink-0 mt-0.5" />
            <span>
              Los usuarios añadidos ven exactamente la <strong>misma ficha y archivos en vivo</strong>: cualquier cambio que haga uno se guarda para ambos al instante.
            </span>
          </div>

          <form
            onSubmit={handleShareWithUser}
            className="bg-[#0e0d18] border border-[#2d2848] rounded-md p-3.5 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Usuario registrado (email o selección)
                </label>
                <div className="flex gap-2">
                  {shareableCandidates.length > 0 ? (
                    <select
                      value={selectedUserEmail}
                      onChange={(e) => setSelectedUserEmail(e.target.value)}
                      className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                    >
                      <option value="">Selecciona un usuario...</option>
                      {shareableCandidates.map((u) => (
                        <option key={u.id} value={u.email}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="email"
                      value={selectedUserEmail}
                      onChange={(e) => setSelectedUserEmail(e.target.value)}
                      placeholder="correo@usuario.com"
                      className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Permisos
                </label>
                <select
                  value={userShareRole}
                  onChange={(e) =>
                    setUserShareRole(e.target.value as "EDITOR" | "VIEWER")
                  }
                  className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                >
                  <option value="EDITOR">Editor (ver y modificar)</option>
                  <option value="VIEWER">Solo lectura</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {ownerInfo ? (
                <span className="text-[10px] font-mono text-purple-300/75">
                  Propietario: <strong className="text-white">{ownerInfo.name}</strong>
                </span>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={savingUserShare || !selectedUserEmail.trim()}
                className="px-3 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{savingUserShare ? "Compartiendo..." : "Añadir usuario"}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {userAccesses.length === 0 ? (
              <div className="border border-dashed border-[#2d2848] rounded-md py-5 text-center text-xs font-chat text-purple-300/75 bg-[#0d0c16]">
                Aún no has compartido este cliente con otro usuario registrado.
              </div>
            ) : (
              userAccesses.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#141322] border border-[#312b4f] rounded-sm px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-silk text-[11px] text-white truncate">
                      {item.user.name}
                    </p>
                    <p className="font-mono text-[10px] text-purple-300/75 truncate">
                      {item.user.email}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleToggleUserRole(item)}
                      className={`px-2 py-1 rounded-sm border font-mono text-[10px] cursor-pointer ${
                        item.role === "EDITOR"
                          ? "bg-cyan-950/40 border-cyan-500/45 text-cyan-200"
                          : "bg-purple-950/40 border-purple-500/45 text-purple-200"
                      }`}
                    >
                      {item.role === "EDITOR" ? "Editor" : "Lectura"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevokeUserAccess(item.id)}
                      title="Quitar acceso"
                      className="p-1.5 rounded-sm bg-[#1f121b] border border-rose-500/40 text-rose-300 hover:border-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="px-3 py-2 rounded-sm bg-[#151326] border border-[#2f294f] text-[11px] font-chat text-purple-200/85 flex items-start gap-2">
            <Shield className="w-4 h-4 text-cyan-300 flex-shrink-0 mt-0.5" />
            <span>
              Cada enlace da acceso aislado <strong>solo a este cliente</strong>{" "}
              (ficha técnica + tablero mensual y subida de fotos/vídeos) sin requerir cuenta.
            </span>
          </div>

          {/* Create Share Link Form */}
          <form
            onSubmit={handleCreate}
            className="bg-[#0e0d18] border border-[#2d2848] rounded-md p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Nombre colaboradora
                </label>
                <input
                  type="text"
                  required
                  value={collaboratorName}
                  onChange={(e) => setCollaboratorName(e.target.value)}
                  placeholder="Ej: Laura"
                  className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  Rol
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as CollaboratorRole)}
                  className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                >
                  <option value="EDITOR">Subir y editar</option>
                  <option value="VIEWER">Solo ver</option>
                </select>
              </div>

              <div>
                <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
                  PIN opcional (4-6 díg.)
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Vacío = directo"
                  className="w-full bg-[#141322] border border-[#322d4d] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPricing((v) => !v)}
                className={`px-2.5 py-1 rounded-sm border text-[11px] font-mono inline-flex items-center gap-1.5 cursor-pointer ${
                  showPricing
                    ? "bg-amber-950/40 border-amber-500/50 text-amber-200"
                    : "bg-[#141322] border-[#322d4d] text-purple-200"
                }`}
              >
                {showPricing ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-emerald-300" />
                )}
                <span>
                  {showPricing
                    ? "Mostrar cuota mensual en el portal"
                    : "Precios y cobros ocultos (recomendado)"}
                </span>
              </button>

              <button
                type="submit"
                disabled={saving || !collaboratorName.trim()}
                className="px-3 py-1.5 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{saving ? "Creando..." : "Generar enlace"}</span>
              </button>
            </div>
          </form>

          {/* Active Links List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-silk text-[10px] text-purple-300 uppercase tracking-wider">
                Enlaces PIN generados ({accesses.length})
              </span>
            </div>

            {loading ? (
              <p className="text-xs font-mono text-purple-300/70">Cargando...</p>
            ) : accesses.length === 0 ? (
              <div className="border border-dashed border-[#2d2848] rounded-md py-6 text-center space-y-1.5 bg-[#0d0c16]">
                <Users className="w-6 h-6 text-purple-400/50 mx-auto" />
                <p className="text-xs font-chat text-purple-300/75">
                  Aún no hay enlaces PIN compartidos para este cliente.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                {accesses.map((item) => {
                  const relativePath = `/share/${item.shareToken}`;
                  const isCopied = copiedId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`border rounded-sm p-3 flex flex-col gap-2 ${
                        item.isActive
                          ? "bg-[#141322] border-[#312b4f]"
                          : "bg-[#110f1a] border-[#241f38] opacity-70"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-silk text-[11px] text-white">
                            {item.collaboratorName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-sm border font-mono text-[9px] ${
                              item.role === "EDITOR"
                                ? "bg-cyan-950/40 border-cyan-500/40 text-cyan-200"
                                : "bg-purple-950/40 border-purple-500/40 text-purple-200"
                            }`}
                          >
                            {item.role === "EDITOR" ? "Editor" : "Lectura"}
                          </span>
                          {item.hasPin && (
                            <span className="px-1.5 py-0.5 rounded-sm border bg-amber-950/40 border-amber-500/40 font-mono text-[9px] text-amber-200 inline-flex items-center gap-1">
                              <KeyRound className="w-2.5 h-2.5" />
                              PIN
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleTogglePricing(item)}
                            className="px-1.5 py-0.5 rounded-sm border bg-[#0e0d18] border-[#2e294a] font-mono text-[9px] text-purple-200 hover:border-purple-400 cursor-pointer"
                          >
                            {item.showPricing ? "Ve cuota €" : "Sin precios"}
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(item)}
                            className="px-2 py-1 rounded-sm bg-[#16272e] border border-cyan-500/50 text-cyan-200 hover:text-white text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-emerald-300" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{isCopied ? "Copiado" : "Copiar URL"}</span>
                          </button>

                          <a
                            href={relativePath}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Abrir portal de ${item.collaboratorName}`}
                            className="p-1.5 rounded-sm bg-[#161425] border border-[#322d4d] text-purple-200 hover:text-white"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>

                          <button
                            type="button"
                            onClick={() => void handleToggleActive(item)}
                            title={item.isActive ? "Pausar enlace" : "Reactivar enlace"}
                            className="p-1.5 rounded-sm bg-[#161425] border border-[#322d4d] text-amber-300 hover:text-white cursor-pointer"
                          >
                            {item.isActive ? (
                              <Pause className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDelete(item.id)}
                            title="Revocar y eliminar enlace"
                            className="p-1.5 rounded-sm bg-[#1f121b] border border-rose-500/40 text-rose-300 hover:border-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[10px] font-mono text-purple-300/75 bg-[#0d0c16] border border-[#242038] rounded-sm px-2 py-1">
                        <Link2 className="w-3 h-3 text-cyan-400 flex-shrink-0" />
                        <span className="truncate">{relativePath}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const ClientShareModal: React.FC<ClientShareModalProps> = ({
  open,
  clientId,
  clientName,
  onClose,
}) => {
  return (
    <ClientModal
      open={open}
      onClose={onClose}
      title={`Compartir: ${clientName}`}
      subtitle="Acceso para equipo y enlaces colaborativos"
      size="lg"
    >
      {open && (
        <ShareModalContent
          key={clientId}
          clientId={clientId}
          clientName={clientName}
        />
      )}
    </ClientModal>
  );
};
