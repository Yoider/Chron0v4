"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ClientPayment, PaymentStatus } from "@/types";
import { ClientDropdownMenu, ClientModal } from "./ClientUiPrimitives";
import { sound } from "@/lib/audio";
import {
  Loader2,
  Pencil,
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
  const pendingItems = payments.filter(
    (p) => p.status === "PENDING" || p.status === "OVERDUE"
  );
  const totalPending = pendingItems.reduce((acc, p) => acc + p.amountEur, 0);
  const pendingCount = pendingItems.length;
  const totalTracked = totalPaid + totalPending;
  const paidPct =
    totalTracked > 0 ? Math.round((totalPaid / totalTracked) * 100) : 0;
  const pendingPct =
    totalTracked > 0 ? Math.round((totalPending / totalTracked) * 100) : 0;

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
    <div className="flex flex-col">
      {/* Stitch Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-[8px] bg-[#d0bcff]/15 flex items-center justify-center text-[#d0bcff] shadow-sm">
            <span className="material-symbols-outlined text-[24px] ms-fill">
              monetization_on
            </span>
          </div>
          <div className="flex flex-col">
            <span className="stitch-label-micro uppercase text-[#cbc3d7] tracking-widest">
              03 // FACTURACIÓN &amp; RECURRENCIA
            </span>
            <h2 className="stitch-headline-md uppercase text-[#e7e0ed] tracking-wide">
              CONTROL DE COBROS ({payments.length})
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#d0bcff] hover:bg-[#e9ddff] text-[#3c0091] stitch-headline-sm uppercase transition-all shadow-md hover:scale-[1.02] cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          <span>+ Registrar cobro</span>
        </button>
      </div>

      {/* Stitch 3 Visual KPI Cards (grid 3 columns) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {/* KPI 1: Cuota mensual base */}
        <div className="relative overflow-hidden rounded-[8px] bg-[#211e27] p-6 shadow-lg flex flex-col justify-between gap-4 bg-gradient-to-br from-[#d0bcff]/10 via-transparent to-transparent">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#d0bcff]/60" />
          <div className="flex items-center justify-between">
            <span className="stitch-body-sm text-[#cbc3d7]">
              Cuota mensual base
            </span>
            <span className="material-symbols-outlined text-[20px] text-[#d0bcff]">
              autorenew
            </span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <span className="stitch-headline-lg text-[#d0bcff]">
              {monthlyFeeEur} €/mes
            </span>
            <span className="stitch-data-mono text-[#cbc3d7]">MRR FIJO</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#37333d] overflow-hidden">
            <div
              className={`h-full bg-[#d0bcff] rounded-full transition-all duration-500 ${
                monthlyFeeEur > 0 ? "w-full" : "w-0"
              }`}
            />
          </div>
        </div>

        {/* KPI 2: Cobrado total */}
        <div className="relative overflow-hidden rounded-[8px] bg-[#211e27] p-6 shadow-lg flex flex-col justify-between gap-4 bg-gradient-to-br from-[#10b981]/10 via-transparent to-transparent">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#10b981]" />
          <div className="flex items-center justify-between">
            <span className="stitch-body-sm text-[#cbc3d7]">Cobrado total</span>
            <span className="material-symbols-outlined text-[20px] text-[#10b981] ms-fill">
              check_circle
            </span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <span className="stitch-headline-lg text-[#10b981]">
              {totalPaid} €
            </span>
            <svg className="w-16 h-7 text-[#10b981]" fill="none" viewBox="0 0 64 28">
              <path
                d="M2 24 L16 18 L30 20 L46 8 L62 4"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
              />
              <circle cx="62" cy="4" fill="currentColor" r="3" />
            </svg>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#37333d] overflow-hidden">
            <div
              className="h-full bg-[#10b981] rounded-full transition-all duration-500"
              style={{ width: `${paidPct}%` }}
            />
          </div>
        </div>

        {/* KPI 3: Pendiente de cobro */}
        <div className="relative overflow-hidden rounded-[8px] bg-[#211e27] p-6 shadow-lg flex flex-col justify-between gap-4 bg-gradient-to-br from-[#f59e0b]/10 via-transparent to-transparent">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#f59e0b]" />
          <div className="flex items-center justify-between">
            <span className="stitch-body-sm text-[#cbc3d7]">
              Pendiente de cobro
            </span>
            <span className="material-symbols-outlined text-[20px] text-[#f59e0b]">
              schedule
            </span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <span className="stitch-headline-lg text-[#f59e0b]">
              {totalPending} €
            </span>
            <span
              className={`stitch-label-micro uppercase px-2 py-1 rounded-[2px] ${
                pendingCount > 0
                  ? "bg-[#f59e0b]/15 text-[#f59e0b]"
                  : "bg-[#10b981]/15 text-[#10b981]"
              }`}
            >
              {pendingCount > 0
                ? `${pendingCount} ${
                    pendingCount === 1 ? "VENCIMIENTO" : "VENCIMIENTOS"
                  }`
                : "AL DÍA"}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#37333d] overflow-hidden">
            <div
              className="h-full bg-[#f59e0b] rounded-full transition-all duration-500"
              style={{ width: `${pendingPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Stitch Ledger History Section */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between px-1">
          <span className="stitch-label-micro uppercase text-[#cbc3d7] tracking-widest">
            HISTORIAL DE MOVIMIENTOS // LEDGER
          </span>
          <span className="stitch-data-mono text-[#cbc3d7]">
            {payments.length} {payments.length === 1 ? "REGISTRO" : "REGISTROS"}
          </span>
        </div>

        {payments.length === 0 ? (
          <div className="rounded-[8px] bg-[#211e27] p-10 text-center space-y-4 shadow-md">
            <div className="w-12 h-12 rounded-[8px] bg-[#f59e0b]/15 text-[#f59e0b] flex items-center justify-center mx-auto">
              <span className="material-symbols-outlined text-[26px] ms-fill">
                monetization_on
              </span>
            </div>
            <p className="stitch-body-sm text-[#cbc3d7] max-w-md mx-auto">
              Sin cobros registrados todavía. Cuando termine la semana de prueba o acuerdes fecha de cuota, regístralo en 1 clic.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[4px] bg-[#d0bcff] hover:bg-[#e9ddff] text-[#3c0091] stitch-headline-sm uppercase shadow-md transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>+ Registrar primer cobro</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {payments.map((pay) => {
              const meta = PAYMENT_STATUS_META[pay.status];
              const isPaid = pay.status === "PAID";
              const isOverdue = pay.status === "OVERDUE";
              const barCls = isPaid
                ? "bg-[#10b981]"
                : isOverdue
                  ? "bg-[#f43f5e]"
                  : pay.status === "PENDING"
                    ? "bg-[#f59e0b]"
                    : "bg-[#958ea0]";
              const badgeCls = isPaid
                ? "bg-[#10b981]/20 text-[#10b981]"
                : isOverdue
                  ? "bg-[#f43f5e]/20 text-[#f43f5e]"
                  : pay.status === "PENDING"
                    ? "bg-[#f59e0b]/20 text-[#f59e0b]"
                    : "bg-[#37333d] text-[#cbc3d7]";
              const amountCls = isPaid
                ? "text-[#10b981]"
                : isOverdue
                  ? "text-[#f43f5e]"
                  : "text-[#f59e0b]";

              return (
                <div
                  key={pay.id}
                  className="relative overflow-hidden rounded-[8px] bg-[#211e27] hover:bg-[#2c2832] transition-colors shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 pl-8"
                >
                  <div
                    className={`absolute left-0 top-0 bottom-0 w-1 transition-colors ${barCls}`}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                    <span
                      className={`stitch-label-micro uppercase px-2.5 py-1 rounded-[2px] shrink-0 w-fit ${badgeCls}`}
                    >
                      {meta.label}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="stitch-body-lg font-semibold text-[#e7e0ed] truncate">
                        {pay.concept}
                      </span>
                      <span className="stitch-body-sm text-[#cbc3d7]">
                        {pay.method || "Sin método"}
                        {pay.dueDate
                          ? ` · Vence ${new Date(
                              pay.dueDate
                            ).toLocaleDateString("es-ES")}`
                          : ""}
                        {pay.paidAt
                          ? ` · Cobrado ${new Date(
                              pay.paidAt
                            ).toLocaleDateString("es-ES")}`
                          : ""}
                        {pay.notes ? ` · ${pay.notes}` : ""}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                    <span
                      className={`stitch-data-mono bg-[#0f0d15] px-4 py-2 rounded-[4px] ${amountCls}`}
                    >
                      {pay.amountEur} €
                    </span>

                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => void handleMarkPaid(pay.id)}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-[#10b981] hover:bg-[#10b981]/90 text-[#003640] stitch-body-sm font-semibold transition-all shadow-sm cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">
                          check
                        </span>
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
                          className="w-9 h-9 rounded-[4px] bg-[#1d1a23] hover:bg-[#3b3742] text-[#cbc3d7] hover:text-[#e7e0ed] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            more_horiz
                          </span>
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
            })}
          </div>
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
