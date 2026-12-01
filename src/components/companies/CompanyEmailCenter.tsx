"use client";

import React, { useEffect, useMemo, useState } from "react";
import type {
  CompanyContact,
  CompanyEmail,
  GmailConnectionStatus,
} from "@/types";
import { sound } from "@/lib/audio";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  X,
} from "lucide-react";

interface CompanyEmailCenterProps {
  companyId: string;
  companyName: string;
  contacts: CompanyContact[];
  emails: CompanyEmail[];
  gmailStatus: GmailConnectionStatus | null;
  preferredContactId: string | null;
  onRefreshCompany: () => Promise<void>;
  onSyncCompanyGmail: () => Promise<void>;
  isSyncingGmail: boolean;
  onAskCopilotDraft: (prompt: string) => void;
}

export const CompanyEmailCenter: React.FC<CompanyEmailCenterProps> = ({
  companyId,
  companyName,
  contacts,
  emails,
  gmailStatus,
  preferredContactId,
  onRefreshCompany,
  onSyncCompanyGmail,
  isSyncingGmail,
  onAskCopilotDraft,
}) => {
  const drafts = useMemo(
    () => emails.filter((e) => e.direction === "DRAFT"),
    [emails]
  );
  const historyEmails = useMemo(
    () =>
      [...emails]
        .filter((e) => e.direction !== "DRAFT")
        .sort((a, b) => {
          const tA = new Date(a.sentAt || a.createdAt).getTime();
          const tB = new Date(b.sentAt || b.createdAt).getTime();
          return tB - tA;
        }),
    [emails]
  );

  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string>("");
  const [toEmail, setToEmail] = useState<string>("");
  const [subject, setSubject] = useState<string>("");
  const [body, setBody] = useState<string>("");

  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const latestDraftKey =
    drafts.length > 0
      ? `${drafts[drafts.length - 1].id}:${drafts[drafts.length - 1].updatedAt}`
      : "none";

  // Sync composer state on company switch or when a new/updated draft arrives from Chron_0V4
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const latestDraft = drafts[drafts.length - 1] ?? null;
      if (latestDraft) {
        setEditingDraftId(latestDraft.id);
        setSelectedContactId(latestDraft.contactId ?? "");
        setToEmail(
          latestDraft.toEmail ??
            contacts.find((c) => c.id === latestDraft.contactId)?.email ??
            ""
        );
        setSubject(latestDraft.subject);
        setBody(latestDraft.body);
        return;
      }

      const defaultContact =
        contacts.find((c) => c.id === preferredContactId) ??
        contacts.find((c) => c.isPrimary) ??
        contacts[0] ??
        null;
      setEditingDraftId(null);
      setSelectedContactId(defaultContact?.id ?? "");
      setToEmail(defaultContact?.email ?? "");
      setSubject("");
      setBody("");
    });
    return () => {
      active = false;
    };
  }, [companyId, latestDraftKey, contacts, preferredContactId, drafts]);

  useEffect(() => {
    if (!preferredContactId) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const target = contacts.find((c) => c.id === preferredContactId);
      if (target) {
        setSelectedContactId(target.id);
        if (target.email) setToEmail(target.email);
      }
    });
    return () => {
      active = false;
    };
  }, [preferredContactId, contacts]);

  const handleSelectContact = (contactId: string) => {
    setSelectedContactId(contactId);
    const match = contacts.find((c) => c.id === contactId);
    if (match?.email) {
      setToEmail(match.email);
    }
  };

  const handleLoadDraft = (draft: CompanyEmail) => {
    sound.playClick();
    setEditingDraftId(draft.id);
    setSelectedContactId(draft.contactId ?? "");
    setToEmail(
      draft.toEmail ??
        contacts.find((c) => c.id === draft.contactId)?.email ??
        ""
    );
    setSubject(draft.subject);
    setBody(draft.body);
    setFeedback(null);
  };

  const handleNewDraft = () => {
    sound.playClick();
    const defaultContact =
      contacts.find((c) => c.id === selectedContactId) ??
      contacts.find((c) => c.isPrimary) ??
      contacts[0];
    setEditingDraftId(null);
    setSelectedContactId(defaultContact?.id ?? "");
    setToEmail(defaultContact?.email ?? "");
    setSubject("");
    setBody("");
    setFeedback(null);
  };

  const handleSaveDraft = async () => {
    if (!subject.trim() || !body.trim()) {
      setFeedback({
        type: "err",
        text: "El asunto y el cuerpo del correo son obligatorios para guardar borrador.",
      });
      return;
    }

    setSavingDraft(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/companies/${companyId}/emails`, {
        method: editingDraftId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingDraftId ? { id: editingDraftId } : {}),
          contactId: selectedContactId || null,
          toEmail: toEmail.trim() || null,
          subject: subject.trim(),
          body: body.trim(),
        }),
      });
      const data: { success?: boolean; email?: CompanyEmail; error?: string } =
        await res.json();

      if (!res.ok || !data.success || !data.email) {
        setFeedback({
          type: "err",
          text: data.error || "No se pudo guardar el borrador.",
        });
        return;
      }

      sound.playHabitComplete();
      setEditingDraftId(data.email.id);
      setFeedback({ type: "ok", text: "Borrador guardado en PostgreSQL." });
      await onRefreshCompany();
    } catch (err) {
      console.error("Error saving draft:", err);
      setFeedback({ type: "err", text: "Error de red guardando borrador." });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    sound.playDelete();
    try {
      await fetch(
        `/api/companies/${companyId}/emails?emailId=${encodeURIComponent(draftId)}`,
        { method: "DELETE" }
      );
      if (editingDraftId === draftId) {
        handleNewDraft();
      }
      await onRefreshCompany();
    } catch (err) {
      console.error("Error deleting draft:", err);
    }
  };

  const handleOpenConfirmSend = () => {
    sound.playClick();
    if (!toEmail.trim()) {
      setFeedback({
        type: "err",
        text: "Indica o selecciona un correo destinatario antes de enviar.",
      });
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setFeedback({
        type: "err",
        text: "Completa asunto y mensaje antes de enviar.",
      });
      return;
    }
    setFeedback(null);
    setIsConfirmModalOpen(true);
  };

  const handleConfirmSendGmail = async () => {
    setSendingEmail(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/companies/${companyId}/emails/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emailId: editingDraftId || undefined,
          contactId: selectedContactId || null,
          toEmail: toEmail.trim(),
          subject: subject.trim(),
          body: body.trim(),
        }),
      });
      const data: { success?: boolean; summary?: string; error?: string } =
        await res.json();

      if (!res.ok || !data.success) {
        setFeedback({
          type: "err",
          text: data.error || "Gmail API no pudo enviar el correo.",
        });
        setIsConfirmModalOpen(false);
        return;
      }

      sound.playHabitComplete();
      setIsConfirmModalOpen(false);
      setEditingDraftId(null);
      setSubject("");
      setBody("");
      setFeedback({
        type: "ok",
        text:
          data.summary ||
          "Correo enviado con Gmail API y registrado en el Árbol Temporal.",
      });
      await onRefreshCompany();
    } catch (err) {
      console.error("Error sending Gmail email:", err);
      setFeedback({ type: "err", text: "Error de red enviando correo." });
      setIsConfirmModalOpen(false);
    } finally {
      setSendingEmail(false);
    }
  };

  const selectedContactObj = contacts.find((c) => c.id === selectedContactId);

  return (
    <div className="space-y-5">
      {/* Draft Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-silk text-purple-300/75 uppercase mr-1">
            Borradores ({drafts.length}):
          </span>
          {drafts.map((d) => (
            <div
              key={d.id}
              className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-chat ${
                editingDraftId === d.id
                  ? "bg-[#23193d] border-[#8b5cf6] text-white"
                  : "bg-[#141222] border-[#2c2745] text-purple-200/80"
              }`}
            >
              <button
                type="button"
                onClick={() => handleLoadDraft(d)}
                className="truncate max-w-[180px] cursor-pointer"
                title={d.subject}
              >
                {d.subject}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteDraft(d.id)}
                className="text-purple-300/55 hover:text-rose-400 cursor-pointer"
                title="Descartar borrador"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={handleNewDraft}
            className="text-[10px] font-mono px-2 py-0.5 bg-[#161426] hover:bg-[#1f1c36] border border-[#2f2b48] text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Nuevo</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            const contactHint = selectedContactObj
              ? `dirigido a ${selectedContactObj.name} (${
                  selectedContactObj.role || "contacto"
                }${selectedContactObj.email ? `, ${selectedContactObj.email}` : ""})`
              : "para el contacto principal";
            onAskCopilotDraft(
              `Redacta un correo profesional y personalizado ${contactHint} de ${companyName} usando todo el contexto de su Árbol Temporal e historial, y guárdalo como borrador con saveCompanyEmailDraft.`
            );
          }}
          className="cyber-btn text-[11px] gap-1.5 border-violet-500/60 text-violet-200"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-300" />
          <span>Redactar / Mejorar con Chron_0V4</span>
        </button>
      </div>

      {/* Email Composer Card */}
      <div className="notion-box p-4 space-y-3">
        {feedback && (
          <div
            className={`px-3 py-2 text-xs font-chat border ${
              feedback.type === "ok"
                ? "bg-emerald-950/50 border-emerald-500/50 text-emerald-200"
                : "bg-rose-950/60 border-rose-500/50 text-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Contacto destinatario
            </label>
            <select
              value={selectedContactId}
              onChange={(e) => handleSelectContact(e.target.value)}
              className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            >
              <option value="">-- Email manual / Sin contacto --</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.role ? ` (${c.role})` : ""}
                  {c.email ? ` · ${c.email}` : " · sin email"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Para (Email) *
            </label>
            <input
              type="email"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="correo@empresa.com"
              className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
            Asunto *
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Ej. Seguimiento InproInnova 2026 — Yoider Murillo (.NET + Next.js + IA)"
            className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
          />
        </div>

        <div>
          <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
            Cuerpo del correo *
          </label>
          <textarea
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Escribe o pide a Chron_0V4 que genere un borrador personalizado aquí..."
            className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-3 py-2 text-xs font-chat text-white outline-none resize-y leading-relaxed"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] font-mono text-purple-300/65">
            {gmailStatus?.connected ? (
              <span className="text-emerald-300">
                Remitente Gmail: {gmailStatus.email}
              </span>
            ) : (
              <span className="text-amber-300">
                Gmail OAuth sin conectar (conéctalo arriba para enviar)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSaveDraft()}
              disabled={savingDraft}
              className="cyber-btn text-[11px] gap-1.5"
            >
              {savingDraft ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Guardar borrador</span>
            </button>

            <button
              type="button"
              onClick={handleOpenConfirmSend}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar correo por Gmail</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sent & Received Email History */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="font-silk text-xs text-white uppercase tracking-wider flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-emerald-400" />
              <span>Trazabilidad de correos enviados y recibidos ({historyEmails.length})</span>
            </h4>
            {gmailStatus?.connected &&
              gmailStatus.supervisorEnabled !== false && (
                <p className="text-[10px] font-mono text-cyan-300/75">
                  Radar Gmail activo vigilando respuestas en hilo y dominio corporativo de {companyName}.
                </p>
              )}
          </div>
          <button
            type="button"
            onClick={() => void onSyncCompanyGmail()}
            disabled={isSyncingGmail}
            className="cyber-btn text-[10px] py-1 px-2.5 gap-1.5"
          >
            <RefreshCw
              className={`w-3 h-3 ${isSyncingGmail ? "animate-spin" : ""}`}
            />
            <span>Sincronizar hilos Gmail</span>
          </button>
        </div>

        {historyEmails.length === 0 ? (
          <div className="notion-box p-5 text-center text-xs font-chat text-purple-300/60">
            Todavía no hay envíos ni respuestas sincronizadas para {companyName}.
          </div>
        ) : (
          <div className="space-y-2.5">
            {historyEmails.map((em) => {
              const isInbound = em.direction === "INBOUND";
              const when = new Date(em.sentAt || em.createdAt).toLocaleString(
                "es-ES",
                {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                }
              );
              return (
                <div
                  key={em.id}
                  className={`notion-box p-3.5 space-y-2 ${
                    isInbound
                      ? "border-cyan-500/50 bg-[#101c26]"
                      : "border-emerald-500/40 bg-[#101d1c]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`pixel-tag text-[9px] inline-flex items-center gap-1 ${
                          isInbound
                            ? "border-cyan-500/60 bg-cyan-950/70 text-cyan-200"
                            : "border-emerald-500/60 bg-emerald-950/70 text-emerald-200"
                        }`}
                      >
                        {isInbound ? (
                          <ArrowDownLeft className="w-3 h-3" />
                        ) : (
                          <ArrowUpRight className="w-3 h-3" />
                        )}
                        <span>{isInbound ? "Recibido" : "Enviado"}</span>
                      </span>
                      {isInbound && em.isRead === false && (
                        <span className="pixel-tag text-[8px] border-cyan-400/80 bg-cyan-950/90 text-cyan-200 animate-pulse">
                          NUEVO
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-purple-200">
                        {isInbound
                          ? `De: ${em.fromEmail || em.contact?.email || "Contacto"}`
                          : `Para: ${em.toEmail || em.contact?.email || "Destino"}`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-purple-300/65">
                      {when}
                    </span>
                  </div>

                  <div className="font-chat text-xs font-semibold text-white">
                    {em.subject}
                  </div>
                  <p className="font-chat text-xs text-purple-100/85 whitespace-pre-wrap leading-relaxed border-t border-white/10 pt-2">
                    {em.body}
                  </p>

                  {isInbound && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onAskCopilotDraft(
                            `Analiza esta respuesta recibida de ${
                              em.fromEmail || em.contact?.email || companyName
                            } con asunto "${em.subject}" y redacta un borrador de respuesta profesional (solo borrador DRAFT, nunca enviar): ${em.body.slice(
                              0,
                              600
                            )}`
                          )
                        }
                        className="cyber-btn text-[10px] py-1 px-2.5 gap-1.5 border-purple-400/60 text-purple-100"
                      >
                        <Sparkles className="w-3 h-3 text-purple-300" />
                        <span>Redactar respuesta IA</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Manual Confirmation Modal */}
      {isConfirmModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-gmail-title"
        >
          <div className="notion-box-purple max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-purple-300" />
                <h3
                  id="confirm-gmail-title"
                  className="font-silk text-xs text-white uppercase"
                >
                  Confirmar envío manual vía Gmail
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="text-purple-300/70 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!gmailStatus?.connected ? (
              <div className="p-3 bg-amber-950/60 border border-amber-500/50 text-xs font-chat text-amber-100 space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-300" />
                  <span>Cuenta Gmail no conectada</span>
                </div>
                <p>
                  Autoriza primero tu cuenta Gmail desde el botón{" "}
                  <strong>Conectar Gmail</strong> para poder despachar este correo directamente.
                </p>
                {gmailStatus?.configured && (
                  <a
                    href="/api/networking/gmail/auth?returnTo=%2F%3Fview%3Dcompanies"
                    className="cyber-btn cyber-btn-accent text-[11px]"
                  >
                    Conectar Gmail ahora
                  </a>
                )}
              </div>
            ) : (
              <>
                <div className="bg-[#0d0c16] border border-[#2c2745] p-3 space-y-1.5 text-xs font-mono">
                  <div>
                    <span className="text-purple-400">De:</span>{" "}
                    <span className="text-emerald-300">{gmailStatus.email}</span>
                  </div>
                  <div>
                    <span className="text-purple-400">Para:</span>{" "}
                    <span className="text-white">{toEmail}</span>
                  </div>
                  <div>
                    <span className="text-purple-400">Asunto:</span>{" "}
                    <span className="text-white">{subject}</span>
                  </div>
                </div>

                <div className="max-h-44 overflow-y-auto bg-[#0d0c16] border border-[#2c2745] p-3 text-xs font-chat text-purple-100 whitespace-pre-wrap leading-relaxed">
                  {body}
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="cyber-btn text-[11px]"
              >
                Cancelar
              </button>
              {gmailStatus?.connected && (
                <button
                  type="button"
                  disabled={sendingEmail}
                  onClick={() => void handleConfirmSendGmail()}
                  className="cyber-btn cyber-btn-accent text-[11px] gap-1.5 disabled:opacity-60"
                >
                  {sendingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {sendingEmail
                      ? "Enviando por Gmail..."
                      : "Confirmar y enviar correo"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
