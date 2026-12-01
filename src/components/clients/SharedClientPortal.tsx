"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  ShieldAlert,
  User,
} from "lucide-react";
import type { ClientStatus, SharedClientBundle } from "@/types";
import { ContentCalendarBoard } from "./ContentCalendarBoard";

interface SharedClientPortalProps {
  token: string;
}

const PORTAL_STATUS_LABEL: Record<ClientStatus, string> = {
  PROSPECT: "Prospecto",
  PROPOSAL_SENT: "Propuesta",
  FREE_TRIAL: "Prueba Gratis",
  ACTIVE: "Activo",
  PAUSED: "Pausado",
  CLOSED: "Cerrado",
};

export const SharedClientPortal: React.FC<SharedClientPortalProps> = ({
  token,
}) => {
  const [bundle, setBundle] = useState<SharedClientBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [requiresPin, setRequiresPin] = useState(false);
  const [pinMeta, setPinMeta] = useState<{
    collaboratorName: string;
    clientName: string;
  } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  const loadPortal = useCallback(async () => {
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFatalError(json.error || "Este enlace compartido no está disponible.");
        setBundle(null);
        setRequiresPin(false);
        return;
      }

      if (json.requiresPin) {
        setRequiresPin(true);
        setPinMeta({
          collaboratorName: json.collaboratorName,
          clientName: json.clientName,
        });
        setBundle(null);
        return;
      }

      setRequiresPin(false);
      setBundle(json.data);
      setFatalError(null);
    } catch {
      setFatalError("No se pudo conectar con el servidor de Chron_0V4.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/share/${encodeURIComponent(token)}`)
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json.success) {
          setFatalError(json.error || "Este enlace compartido no está disponible.");
        } else if (json.requiresPin) {
          setRequiresPin(true);
          setPinMeta({
            collaboratorName: json.collaboratorName,
            clientName: json.clientName,
          });
        } else {
          setRequiresPin(false);
          setBundle(json.data);
        }
      })
      .catch(() => {
        if (active) {
          setFatalError("No se pudo conectar con el servidor de Chron_0V4.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim() || verifyingPin) return;
    setVerifyingPin(true);
    setPinError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_pin", pin: pinInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "PIN incorrecto");
      }
      setRequiresPin(false);
      setBundle(json.data);
      setPinInput("");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "PIN incorrecto");
    } finally {
      setVerifyingPin(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0912] text-white flex items-center justify-center p-4">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-[#131220] border-2 border-[#342e52] rounded-md shadow-[4px_4px_0_#050509] font-mono text-xs text-cyan-200">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>Cargando espacio colaborativo...</span>
        </div>
      </div>
    );
  }

  if (fatalError) {
    return (
      <div className="min-h-screen bg-[#0a0912] text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#131220] border-2 border-rose-500/60 rounded-md shadow-[5px_5px_0_#050509] p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="font-silk text-sm text-white uppercase">
            Acceso no disponible
          </h1>
          <p className="text-xs font-chat text-purple-200/80">{fatalError}</p>
        </div>
      </div>
    );
  }

  if (requiresPin && pinMeta) {
    return (
      <div className="min-h-screen bg-[#0a0912] text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleVerifyPin}
          className="max-w-sm w-full bg-[#131220] border-2 border-[#4d437a] rounded-md shadow-[5px_5px_0_#050509] p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-sm bg-[#1b1830] border border-[#4d437a] flex items-center justify-center">
              <Lock className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <p className="font-silk text-[10px] text-cyan-300 uppercase">
                CHRON_0V4 // PORTAL COLABORATIVO
              </p>
              <h1 className="font-silk text-xs text-white truncate">
                {pinMeta.clientName}
              </h1>
            </div>
          </div>

          <p className="text-xs font-chat text-purple-200/85">
            Hola <strong>{pinMeta.collaboratorName}</strong>, introduce el PIN de acceso para entrar en la ficha y subir contenido.
          </p>

          {pinError && (
            <div className="px-3 py-1.5 rounded-sm bg-rose-950/60 border border-rose-500/60 font-mono text-[11px] text-rose-200">
              {pinError}
            </div>
          )}

          <div>
            <label className="block font-silk text-[10px] text-purple-200 uppercase mb-1">
              PIN de acceso
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-3.5 h-3.5 text-purple-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  autoFocus
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••"
                  className="w-full bg-[#0d0c16] border border-[#363056] rounded-sm pl-8 pr-3 py-2 text-sm font-mono text-white outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="submit"
                disabled={verifyingPin || !pinInput.trim()}
                className="px-4 py-2 rounded-sm bg-[#16272e] border border-cyan-500/70 shadow-[2px_2px_0_#07070c] font-silk text-[10px] text-cyan-100 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {verifyingPin ? "..." : "Entrar"}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (!bundle) return null;

  const { client, share, contentBlocks } = bundle;
  const whatsappDigits = client.whatsapp?.replace(/[^\d]/g, "") ?? "";

  return (
    <div className="min-h-screen bg-[#0a0912] text-white flex flex-col">
      {/* Top Bar */}
      <header className="px-4 sm:px-6 py-3 bg-[#100f1b] border-b border-[#282340] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-sm bg-[#1b1830] border-2 border-[#4d437a] shadow-[2px_2px_0_#050509] flex items-center justify-center">
            <Briefcase className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <p className="font-silk text-[10px] text-cyan-300 tracking-wider uppercase">
              CHRON_0V4 // ESPACIO COLABORATIVO
            </p>
            <p className="text-[11px] font-mono text-purple-200/80">
              Cliente asignado en exclusiva
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-[#161425] border border-[#342e52] font-mono text-[11px] text-purple-100">
            <User className="w-3.5 h-3.5 text-cyan-300" />
            <span>{share.collaboratorName}</span>
          </span>
          <span className="px-2 py-1 rounded-sm bg-[#122229] border border-cyan-500/45 font-mono text-[10px] text-cyan-200">
            {share.role === "EDITOR" ? "Editora de contenido" : "Solo lectura"}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 space-y-5 flex-1">
        {/* Client Technical Sheet Card (without pricing unless allowed) */}
        <section className="bg-[#131220] border-2 border-[#312b4f] rounded-md shadow-[4px_4px_0_#050509] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-silk text-sm sm:text-base text-white">
                  {client.name}
                </h1>
                <span className="px-2 py-0.5 rounded-sm bg-[#1a172b] border border-purple-500/40 font-mono text-[10px] text-purple-200">
                  {PORTAL_STATUS_LABEL[client.status] ?? client.status}
                </span>
                {share.showPricing &&
                  typeof client.monthlyFeeEur === "number" && (
                    <span className="px-2 py-0.5 rounded-sm bg-[#0e1b18] border border-emerald-500/45 text-[11px] font-mono font-bold text-emerald-300">
                      {client.monthlyFeeEur} €/mes
                    </span>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs font-chat text-purple-200/80">
                {client.businessType && <span>{client.businessType}</span>}
                {client.contactName && (
                  <span>
                    · Contacto: <strong>{client.contactName}</strong>
                    {client.contactRole ? ` (${client.contactRole})` : ""}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-sm bg-[#0f221b] border border-emerald-500/45 text-[11px] font-mono text-emerald-200 hover:text-white inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              )}
              {client.instagramUrl && (
                <a
                  href={client.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-sm bg-[#102029] border border-cyan-500/45 text-[11px] font-mono text-cyan-200 hover:text-white inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Instagram</span>
                </a>
              )}
              {client.googleMapsUrl && (
                <a
                  href={client.googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-sm bg-[#241a0e] border border-amber-500/45 text-[11px] font-mono text-amber-200 hover:text-white inline-flex items-center gap-1"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Maps</span>
                </a>
              )}
              {(client.websiteProdUrl || client.websiteDemoUrl) && (
                <a
                  href={client.websiteProdUrl || client.websiteDemoUrl || "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-sm bg-[#19152b] border border-purple-500/45 text-[11px] font-mono text-purple-200 hover:text-white inline-flex items-center gap-1"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{client.websiteProdUrl ? "Web" : "Demo"}</span>
                </a>
              )}
            </div>
          </div>

          {client.generalSummary && (
            <div className="pt-2.5 border-t border-white/10">
              <p className="text-xs font-chat text-purple-100/85 leading-relaxed">
                {client.generalSummary}
              </p>
            </div>
          )}
        </section>

        {/* Collaborative Monthly Calendar Board + 16-32 bit Folder Upload */}
        <section className="space-y-2">
          <ContentCalendarBoard
            blocks={contentBlocks}
            apiMode={{
              mode: "share",
              shareToken: token,
              actorName: share.collaboratorName,
            }}
            readOnly={share.role !== "EDITOR"}
            onRefreshBlocks={loadPortal}
          />
        </section>
      </main>
    </div>
  );
};
