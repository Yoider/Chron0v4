"use client";

import React, { useEffect, useState } from "react";
import type { ClientDetail } from "@/types";
import { sound } from "@/lib/audio";
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  MessageCircle,
  Save,
} from "lucide-react";

interface ClientChannelsPanelProps {
  client: ClientDetail;
  embeddedInModal?: boolean;
  onRefreshClient: () => Promise<void>;
  onSaved?: () => void;
  onCancel?: () => void;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

export const ClientChannelsPanel: React.FC<ClientChannelsPanelProps> = ({
  client,
  embeddedInModal = false,
  onRefreshClient,
  onSaved,
  onCancel,
}) => {
  const [contactName, setContactName] = useState(client.contactName ?? "");
  const [contactRole, setContactRole] = useState(client.contactRole ?? "");
  const [whatsapp, setWhatsapp] = useState(client.whatsapp ?? "");
  const [email, setEmail] = useState(client.email ?? "");
  const [instagramUrl, setInstagramUrl] = useState(client.instagramUrl ?? "");
  const [googleMapsUrl, setGoogleMapsUrl] = useState(client.googleMapsUrl ?? "");
  const [websiteDemoUrl, setWebsiteDemoUrl] = useState(
    client.websiteDemoUrl ?? ""
  );
  const [websiteProdUrl, setWebsiteProdUrl] = useState(
    client.websiteProdUrl ?? ""
  );
  const [trialEndsAt, setTrialEndsAt] = useState(
    toDateInputValue(client.trialEndsAt)
  );
  const [nextBillingDate, setNextBillingDate] = useState(
    toDateInputValue(client.nextBillingDate)
  );
  const [accessNotes, setAccessNotes] = useState(client.accessNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setContactName(client.contactName ?? "");
      setContactRole(client.contactRole ?? "");
      setWhatsapp(client.whatsapp ?? "");
      setEmail(client.email ?? "");
      setInstagramUrl(client.instagramUrl ?? "");
      setGoogleMapsUrl(client.googleMapsUrl ?? "");
      setWebsiteDemoUrl(client.websiteDemoUrl ?? "");
      setWebsiteProdUrl(client.websiteProdUrl ?? "");
      setTrialEndsAt(toDateInputValue(client.trialEndsAt));
      setNextBillingDate(toDateInputValue(client.nextBillingDate));
      setAccessNotes(client.accessNotes ?? "");
      setFeedback(null);
    });
    return () => {
      active = false;
    };
  }, [client]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    sound.playClick();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactName,
          contactRole,
          whatsapp,
          email,
          instagramUrl,
          googleMapsUrl,
          websiteDemoUrl,
          websiteProdUrl,
          trialEndsAt: trialEndsAt || null,
          nextBillingDate: nextBillingDate || null,
          accessNotes,
        }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setFeedback(
          data.error || "Error guardando datos de contacto y canales."
        );
        return;
      }
      sound.playHabitComplete();
      setFeedback("Canales, fechas y notas operativas guardados.");
      await onRefreshClient();
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  const whatsappDigits = whatsapp.replace(/[^\d]/g, "");

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {feedback && (
        <div className="px-3 py-2 bg-[#161327] border border-[#4c337d] rounded-sm text-xs font-chat text-purple-100">
          {feedback}
        </div>
      )}

      <div
        className={
          embeddedInModal ? "space-y-3" : "notion-box p-4 space-y-3"
        }
      >
        {!embeddedInModal && (
          <h3 className="font-silk text-xs text-white uppercase">
            Contacto, Redes & Web
          </h3>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Persona de contacto
            </label>
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Nombre de dueña/o o encargado"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Cargo / Rol
            </label>
            <input
              type="text"
              value={contactRole}
              onChange={(e) => setContactRole(e.target.value)}
              placeholder="Ej. Propietaria / Gerencia"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-silk text-emerald-300 uppercase">
                WhatsApp directo
              </label>
              {whatsappDigits && (
                <a
                  href={`https://wa.me/${whatsappDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-mono text-emerald-300 hover:underline inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>Abrir chat</span>
                </a>
              )}
            </div>
            <input
              type="text"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+34 6XX XXX XXX"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-emerald-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Email (opcional)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contacto@negocio.com"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-silk text-purple-300/80 uppercase">
                Instagram
              </label>
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-mono text-cyan-300 hover:underline inline-flex items-center gap-1"
                >
                  <span>Abrir IG</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
            <input
              type="url"
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              placeholder="https://www.instagram.com/..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-cyan-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-cyan-200 outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-silk text-purple-300/80 uppercase">
                Ficha Google Maps
              </label>
              {googleMapsUrl && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] font-mono text-cyan-300 hover:underline inline-flex items-center gap-1"
                >
                  <span>Ver mapa</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
            <input
              type="url"
              value={googleMapsUrl}
              onChange={(e) => setGoogleMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-cyan-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-cyan-200 outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-cyan-300 uppercase mb-1">
              Web Demo Semana Gratis (0 €)
            </label>
            <input
              type="url"
              value={websiteDemoUrl}
              onChange={(e) => setWebsiteDemoUrl(e.target.value)}
              placeholder="https://alipapa-demo.n0v4.es"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-cyan-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-cyan-200 outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-emerald-300 uppercase mb-1">
              Web Producción (Dominio propio)
            </label>
            <input
              type="url"
              value={websiteProdUrl}
              onChange={(e) => setWebsiteProdUrl(e.target.value)}
              placeholder="https://alipapa.es"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-emerald-400 rounded-sm px-2.5 py-1.5 text-xs font-mono text-emerald-200 outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Fin Semana de Prueba
            </label>
            <input
              type="date"
              value={trialEndsAt}
              onChange={(e) => setTrialEndsAt(e.target.value)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Próxima fecha de cobro
            </label>
            <input
              type="date"
              value={nextBillingDate}
              onChange={(e) => setNextBillingDate(e.target.value)}
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>
        </div>
      </div>

      {/* Operational Notes / References (Security Warning) */}
      <div
        className={
          embeddedInModal
            ? "pt-3 border-t border-[#26233b] space-y-2.5"
            : "notion-box p-4 space-y-2"
        }
      >
        <div className="p-2.5 bg-amber-950/45 border border-amber-500/45 rounded-sm text-[11px] font-chat text-amber-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-300 flex-shrink-0 mt-0.5" />
          <span>
            <strong>Seguridad:</strong> Usa este campo solo para anotar
            referencias, DNS o responsable de cada canal.{" "}
            <strong>Nunca guardes contraseñas en texto plano</strong>.
          </span>
        </div>

        <label className="block text-[10px] font-silk text-purple-300/80 uppercase">
          Notas operativas / referencias de cuentas
        </label>
        <textarea
          rows={3}
          value={accessNotes}
          onChange={(e) => setAccessNotes(e.target.value)}
          placeholder="Ej. Carta recibida por WhatsApp; hosting previsto en Hostinger KVM..."
          className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-2 text-xs font-chat text-white outline-none"
        />

        <div className="flex justify-end gap-2 pt-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? "Guardando..." : "Guardar canales y notas"}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
