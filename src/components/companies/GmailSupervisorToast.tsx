"use client";

import React from "react";
import type { GmailReplyAlert } from "@/types";
import { ArrowRight, Mail, X } from "lucide-react";

interface GmailSupervisorToastProps {
  toasts: GmailReplyAlert[];
  onOpenCompany: (companyId: string) => void;
  onDismiss: (emailId: string) => void;
}

export const GmailSupervisorToast: React.FC<GmailSupervisorToastProps> = ({
  toasts,
  onOpenCompany,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 w-[min(380px,calc(100vw-2rem))] pointer-events-none"
      role="region"
      aria-label="Notificaciones de respuestas Gmail"
    >
      {toasts.map((alert) => {
        const when = new Date(alert.receivedAt).toLocaleTimeString("es-ES", {
          hour: "2-digit",
          minute: "2-digit",
        });

        return (
          <div
            key={alert.emailId}
            className="pointer-events-auto bg-[#101b27]/95 border border-cyan-400/75 shadow-[4px_4px_0px_#06060a,0_0_20px_rgba(34,211,238,0.22)] p-3.5 space-y-2 animate-fade-in"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="pixel-tag text-[8px] border-cyan-400/80 bg-cyan-950/90 text-cyan-200 inline-flex items-center gap-1 animate-pulse">
                  <Mail className="w-2.5 h-2.5" />
                  <span>RESPUESTA GMAIL</span>
                </span>
                <span className="pixel-tag text-[8px] border-emerald-500/60 bg-emerald-950/75 text-emerald-200 truncate max-w-[160px]">
                  {alert.companyName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="text-[10px] font-mono text-cyan-200/70">
                  {when}
                </span>
                <button
                  type="button"
                  onClick={() => onDismiss(alert.emailId)}
                  aria-label="Cerrar notificación"
                  className="text-purple-300/75 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="text-[11px] font-mono text-cyan-200 truncate">
                De: {alert.fromDisplay}
                {alert.fromEmail && alert.fromDisplay !== alert.fromEmail
                  ? ` <${alert.fromEmail}>`
                  : ""}
              </div>
              <div className="font-chat text-xs font-semibold text-white truncate">
                {alert.subject}
              </div>
              {alert.snippet && (
                <p className="font-chat text-[11px] text-purple-100/80 line-clamp-2 leading-snug">
                  {alert.snippet}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onOpenCompany(alert.companyId);
                  onDismiss(alert.emailId);
                }}
                className="cyber-btn cyber-btn-accent text-[10px] py-1 px-2.5 gap-1 cursor-pointer"
              >
                <span>Ver correo</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
