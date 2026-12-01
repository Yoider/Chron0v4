"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ClientPayment, PaymentStatus } from "@/types";
import { ClientDropdownMenu, ClientModal } from "./ClientUiPrimitives";
import { sound } from "@/lib/audio";
import {
  Check,
  Coins,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

interface ClientPaymentsPanelProps {
  clientId: string;
  monthlyFeeEur: number;
  payments: ClientPayment[];
  createTriggerSeq?: number;
  onCreateTriggerConsumed?: () => void;
  onRefreshClient: () => Promise<void>;
}

const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; cls: string }
> = {
  PENDING: {
    label: "Pendiente",
    cls: "border-amber-500/60 bg-amber-950/70 text-amber-200",
  },
  PAID: {
    label: "Pagado",
    cls: "border-emerald-500/60 bg-emerald-950/70 text-emerald-200",
  },
  OVERDUE: {
    label: "Vencido",
    cls: "border-rose-500/70 bg-rose-950/80 text-rose-200",
  },
  CANCELLED: {
    label: "Cancelado",
    cls: "border-zinc-600/60 bg-zinc-900/70 text-zinc-400",
  },
};

export const ClientPaymentsPanel: React.FC<ClientPaymentsPanelProps> = ({
  clientId,
  monthlyFeeEur,
  payments,
  createTriggerSeq = 0,
  onCreateTriggerConsumed,
  onRefreshClient,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [concept, setConcept] = useState("");
  const [amountEur, setAmountEur] = useState<string>(
    String(monthlyFeeEur > 0 ? monthlyFeeEur : 150)
  );
  const [status, setStatus] = useState<PaymentStatus>("PENDING");
  const [dueDate, setDueDate] = useState("");
  const [method, setMethod] = useState("Transferencia / Bizum");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const lastSeqRef = useRef(0);

  const openCreateModal = () => {
    sound.playClick();
    setEditingId(null);
    setConcept("");
    setAmountEur(String(monthlyFeeEur > 0 ? monthlyFeeEur : 150));
    setStatus("PENDING");
    setDueDate("");
    setMethod("Transferencia / Bizum");
    setNotes("");
    setModalError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (pay: ClientPayment) => {
    sound.playClick();
    setEditingId(pay.id);
    setConcept(pay.concept);
    setAmountEur(String(pay.amountEur));
    setStatus(pay.status);
    setDueDate(pay.dueDate ? pay.dueDate.slice(0, 10) : "");
    setMethod(pay.method ?? "Transferencia / Bizum");
    setNotes(pay.notes ?? "");
    setModalError(null);
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (!createTriggerSeq || createTriggerSeq === lastSeqRef.current) return;
    lastSeqRef.current = createTriggerSeq;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setEditingId(null);
      setConcept("");
      setAmountEur(String(monthlyFeeEur > 0 ? monthlyFeeEur : 150));
      setStatus("PENDING");
      setDueDate("");
      setMethod("Transferencia / Bizum");
      setNotes("");
      setModalError(null);
      setIsModalOpen(true);
      onCreateTriggerConsumed?.();
    });
    return () => {
      active = false;
    };
  }, [createTriggerSeq, monthlyFeeEur, onCreateTriggerConsumed]);

  const totalPaid = payments
    .filter((p) => p.status === "PAID")
    .reduce((acc, p) => acc + p.amountEur, 0);
  const totalPending = payments
    .filter((p) => p.status === "PENDING" || p.status === "OVERDUE")
    .reduce((acc, p) => acc + p.amountEur, 0);

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concept.trim() || saving) return;
    sound.playClick();
    setSaving(true);
    setModalError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/payments`, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          concept: concept.trim(),
          amountEur: Number(amountEur) || 0,
          status,
          dueDate: dueDate || null,
          method: method.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setModalError(data.error || "No se pudo guardar el cobro.");
        return;
      }
      sound.playHabitComplete();
      setIsModalOpen(false);
      await onRefreshClient();
    } catch {
      setModalError("Error de red al guardar el cobro.");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (paymentId: string) => {
    sound.playHabitComplete();
    await fetch(`/api/clients/${clientId}/payments`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: paymentId, status: "PAID" }),
    });
    await onRefreshClient();
  };

  const handleDelete = async (paymentId: string) => {
    sound.playDelete();
    await fetch(
      `/api/clients/${clientId}/payments?paymentId=${encodeURIComponent(
        paymentId
      )}`,
      { method: "DELETE" }
    );
    await onRefreshClient();
  };

  return (
    <div className="space-y-3.5">
      {/* Financial Summary + CTA */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-mono text-purple-200 flex items-center gap-1.5">
          <Coins className="w-4 h-4 text-amber-300" />
          <span>Control de Cobros ({payments.length})</span>
        </span>
        <button
          type="button"
          onClick={openCreateModal}
          className="cyber-btn cyber-btn-accent text-[11px] py-1 px-2.5 gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Registrar cobro</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-[#131220] border border-[#27233d] rounded-md p-3">
          <div className="text-[10px] font-mono text-purple-300/70">
            Cuota mensual base
          </div>
          <div className="font-silk text-base text-white mt-0.5">
            {monthlyFeeEur} €/mes
          </div>
        </div>
        <div className="bg-emerald-950/20 border border-emerald-500/40 rounded-md p-3">
          <div className="text-[10px] font-mono text-emerald-300/80">
            Cobrado total
          </div>
          <div className="font-silk text-base text-emerald-300 mt-0.5">
            {totalPaid} €
          </div>
        </div>
        <div className="bg-amber-950/20 border border-amber-500/40 rounded-md p-3">
          <div className="text-[10px] font-mono text-amber-300/80">
            Pendiente de cobro
          </div>
          <div className="font-silk text-base text-amber-200 mt-0.5">
            {totalPending} €
          </div>
        </div>
      </div>

      {/* Payments History */}
      <div className="space-y-2">
        {payments.length === 0 ? (
          <div className="bg-[#131220] border border-[#27233d] rounded-md p-6 text-center space-y-2.5">
            <Coins className="w-5 h-5 text-amber-300/75 mx-auto" />
            <p className="text-xs font-chat text-purple-200/70 max-w-md mx-auto">
              Sin cobros registrados todavía. Cuando termine la semana de prueba o acuerdes fecha de cuota, regístralo en 1 clic.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Registrar primer cobro</span>
            </button>
          </div>
        ) : (
          payments.map((pay) => {
            const meta = PAYMENT_STATUS_META[pay.status];
            return (
              <div
                key={pay.id}
                className="bg-[#131220] border border-[#27233d] hover:border-[#3c365c] rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`pixel-tag text-[8px] ${meta.cls}`}>
                      {meta.label}
                    </span>
                    <span className="font-chat text-xs font-semibold text-white">
                      {pay.concept}
                    </span>
                    <span className="font-mono text-xs text-emerald-300 font-bold">
                      {pay.amountEur} €
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-purple-300/70">
                    {pay.method || "Sin método"}
                    {pay.dueDate
                      ? ` · Vence ${new Date(pay.dueDate).toLocaleDateString(
                          "es-ES"
                        )}`
                      : ""}
                    {pay.paidAt
                      ? ` · Cobrado ${new Date(pay.paidAt).toLocaleDateString(
                          "es-ES"
                        )}`
                      : ""}
                    {pay.notes ? ` · ${pay.notes}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {pay.status !== "PAID" && (
                    <button
                      type="button"
                      onClick={() => void handleMarkPaid(pay.id)}
                      className="cyber-btn text-[10px] py-1 px-2.5 gap-1 border-emerald-500/60 text-emerald-200"
                    >
                      <Check className="w-3 h-3" />
                      <span>Marcar pagado</span>
                    </button>
                  )}

                  <ClientDropdownMenu
                    widthClass="w-40"
                    renderTrigger={({ toggle }) => (
                      <button
                        type="button"
                        onClick={toggle}
                        aria-label={`Opciones de ${pay.concept}`}
                        className="p-1.5 rounded-sm border border-[#2a2642] bg-[#161426] hover:border-purple-400 text-purple-200 cursor-pointer"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                    )}
                    items={[
                      {
                        id: "edit",
                        label: "Editar cobro",
                        icon: <Pencil className="w-3.5 h-3.5" />,
                        onSelect: () => openEditModal(pay),
                      },
                      "divider",
                      {
                        id: "delete",
                        label: "Eliminar",
                        danger: true,
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        onSelect: () => void handleDelete(pay.id),
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Payment Modal */}
      <ClientModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingId ? "Editar cobro" : "Registrar nuevo cobro"}
        subtitle="Cuotas mensuales, adelantos o pagos únicos del cliente."
        size="md"
      >
        <form onSubmit={handleSavePayment} className="space-y-3">
          {modalError && (
            <div className="px-3 py-2 bg-rose-950/60 border border-rose-500/60 rounded-sm text-xs font-chat text-rose-100">
              {modalError}
            </div>
          )}

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Concepto de cobro *
            </label>
            <input
              type="text"
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Mensualidad Diciembre 2026"
              className="w-full bg-[#0c0b14] border border-[#2f2b48] focus:border-purple-400 rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-silk text-emerald-300 uppercase mb-1">
                Importe (€) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={amountEur}
                onChange={(e) => setAmountEur(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-emerald-300 outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Estado
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PaymentStatus)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              >
                <option value="PENDING">Pendiente</option>
                <option value="PAID">Pagado</option>
                <option value="OVERDUE">Vencido</option>
                <option value="CANCELLED">Cancelado</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Fecha límite / vencimiento
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-mono text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
                Método de pago
              </label>
              <input
                type="text"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                placeholder="Transferencia / Bizum / Efectivo"
                className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-silk text-purple-300/80 uppercase mb-1">
              Notas (opcional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Factura, referencia Bizum o condiciones..."
              className="w-full bg-[#0c0b14] border border-[#2f2b48] rounded-sm px-2.5 py-1.5 text-xs font-chat text-white outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#26233b]">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="cyber-btn text-[11px]"
            >
              Cancelar
            </button>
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
              <span>{editingId ? "Guardar cambios" : "Registrar cobro"}</span>
            </button>
          </div>
        </form>
      </ClientModal>
    </div>
  );
};
