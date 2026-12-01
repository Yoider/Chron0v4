"use client";

import React, { useState } from "react";
import type { CompanyContact } from "@/types";
import { sound } from "@/lib/audio";
import {
  Check,
  Edit3,
  ExternalLink,
  Mail,
  Phone,
  Plus,
  Send,
  Star,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";

interface CompanyContactsPanelProps {
  companyId: string;
  contacts: CompanyContact[];
  onRefreshCompany: () => Promise<void>;
  onComposeForContact: (contact: CompanyContact) => void;
}

interface ContactFormState {
  id?: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  notes: string;
  isPrimary: boolean;
}

const EMPTY_FORM: ContactFormState = {
  name: "",
  role: "",
  email: "",
  phone: "",
  linkedinUrl: "",
  notes: "",
  isPrimary: false,
};

export const CompanyContactsPanel: React.FC<CompanyContactsPanelProps> = ({
  companyId,
  contacts,
  onRefreshCompany,
  onComposeForContact,
}) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openNewForm = () => {
    sound.playClick();
    setForm({ ...EMPTY_FORM, isPrimary: contacts.length === 0 });
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const openEditForm = (contact: CompanyContact) => {
    sound.playClick();
    setForm({
      id: contact.id,
      name: contact.name,
      role: contact.role ?? "",
      email: contact.email ?? "",
      phone: contact.phone ?? "",
      linkedinUrl: contact.linkedinUrl ?? "",
      notes: contact.notes ?? "",
      isPrimary: contact.isPrimary,
    });
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setErrorMsg("El nombre del contacto es obligatorio.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch(`/api/companies/${companyId}/contacts`, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data: { success?: boolean; error?: string } = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "No se pudo guardar el contacto.");
        return;
      }
      sound.playHabitComplete();
      setIsFormOpen(false);
      setForm(EMPTY_FORM);
      await onRefreshCompany();
    } catch (err) {
      console.error("Error saving contact:", err);
      setErrorMsg("Error de red guardando contacto.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetPrimary = async (contactId: string) => {
    sound.playClick();
    try {
      await fetch(`/api/companies/${companyId}/contacts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: contactId, isPrimary: true }),
      });
      await onRefreshCompany();
    } catch (err) {
      console.error("Error updating primary contact:", err);
    }
  };

  const handleDelete = async (contact: CompanyContact) => {
    sound.playDelete();
    try {
      await fetch(
        `/api/companies/${companyId}/contacts?contactId=${encodeURIComponent(contact.id)}`,
        { method: "DELETE" }
      );
      await onRefreshCompany();
    } catch (err) {
      console.error("Error deleting contact:", err);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-silk text-xs text-white uppercase tracking-wider">
            Contactos vinculados ({contacts.length})
          </h3>
          <p className="text-[11px] font-chat text-purple-300/65 mt-0.5">
            Gestiona múltiples interlocutores (RRHH, CTO, directivos) conectados a esta empresa.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Añadir contacto</span>
        </button>
      </div>

      {isFormOpen && (
        <form
          onSubmit={handleSave}
          className="notion-box-purple p-4 space-y-3 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <span className="font-silk text-[11px] text-purple-200 uppercase">
              {form.id ? "Editar contacto" : "Nuevo contacto de empresa"}
            </span>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="text-purple-300/70 hover:text-white p-1"
              aria-label="Cerrar formulario de contacto"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMsg && (
            <div className="text-[11px] bg-rose-950/60 border border-rose-500/50 text-rose-200 px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Nombre *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. Laura Gómez / RRHH"
                className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Cargo / Área
              </label>
              <input
                type="text"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                placeholder="Ej. RRHH, CTO, Tech Lead"
                className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Email directo
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="talento@empresa.com"
                className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Teléfono / WhatsApp
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+34 600 00 00 00"
                className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Notas específicas del contacto
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Ej. Nos atendió en el stand de InproInnova, interesado en perfil .NET + IA."
              className="w-full bg-[#0d0c16] border border-[#2f2b48] focus:border-[#8b5cf6] px-2.5 py-1.5 text-xs font-chat text-white outline-none resize-y"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-chat text-purple-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isPrimary}
                onChange={(e) =>
                  setForm((p) => ({ ...p, isPrimary: e.target.checked }))
                }
                className="accent-[#7c3aed]"
              />
              <span>Contacto principal de la empresa</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="cyber-btn text-[11px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="cyber-btn cyber-btn-accent text-[11px] gap-1.5 disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? "Guardando..." : "Guardar contacto"}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="notion-box p-6 text-center space-y-2">
          <Plus className="w-6 h-6 text-purple-400/60 mx-auto" />
          <p className="font-chat text-xs text-purple-200/80">
            Aún no hay contactos registrados para esta empresa.
          </p>
          <p className="font-chat text-[11px] text-purple-300/55">
            Añade a la persona de RRHH o directivo técnico para poder dirigir tus correos desde Chron_0V4.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className={`notion-box p-3.5 flex flex-col justify-between gap-3 ${
                contact.isPrimary ? "border-[#6d28d9] bg-[#161326]" : ""
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-chat text-sm font-semibold text-white truncate">
                        {contact.name}
                      </span>
                      {contact.isPrimary && (
                        <span className="pixel-tag text-[9px] border-amber-500/60 bg-amber-950/60 text-amber-200">
                          ★ Principal
                        </span>
                      )}
                    </div>
                    {contact.role && (
                      <div className="text-[11px] font-mono text-cyan-300/85 mt-0.5">
                        {contact.role}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    {!contact.isPrimary && (
                      <button
                        type="button"
                        onClick={() => void handleSetPrimary(contact.id)}
                        title="Marcar como contacto principal"
                        className="p-1.5 text-purple-300/65 hover:text-amber-300 hover:bg-[#1e1b33] transition-colors"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForm(contact)}
                      title="Editar contacto"
                      className="p-1.5 text-purple-300/65 hover:text-white hover:bg-[#1e1b33] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(contact)}
                      title="Eliminar contacto"
                      className="p-1.5 text-purple-300/65 hover:text-rose-400 hover:bg-[#2a1728] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 text-[11px] font-mono text-purple-200/85 pt-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <Mail className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                    <span>{contact.email || "Sin correo registrado"}</span>
                  </div>
                  {contact.phone && (
                    <div className="flex items-center gap-1.5 truncate">
                      <Phone className="w-3 h-3 text-cyan-400 flex-shrink-0" />
                      <span>{contact.phone}</span>
                    </div>
                  )}
                  {contact.linkedinUrl && (
                    <a
                      href={contact.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-purple-300 hover:text-white underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>LinkedIn</span>
                    </a>
                  )}
                </div>

                {contact.notes && (
                  <p className="text-[11px] font-chat text-purple-300/75 leading-relaxed pt-1 border-t border-[#252239]">
                    {contact.notes}
                  </p>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onComposeForContact(contact);
                  }}
                  className="cyber-btn text-[10px] py-1 px-2.5 gap-1.5 text-emerald-200 border-emerald-500/45 hover:border-emerald-400"
                >
                  <Send className="w-3 h-3" />
                  <span>Escribir a {contact.name.split(" ")[0]}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
