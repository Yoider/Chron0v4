"use client";

import React, { useEffect, useRef, useState } from "react";
import { sound } from "@/lib/audio";
import { ChevronDown, X } from "lucide-react";

interface ClientModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg" | "xl";
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const MODAL_SIZE_CLASS: Record<NonNullable<ClientModalProps["size"]>, string> = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

export const ClientModal: React.FC<ClientModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full ${MODAL_SIZE_CLASS[size]} bg-[#12111d] border border-[#322d4d] rounded-md shadow-[0_20px_60px_rgba(0,0,0,0.75)] flex flex-col max-h-[88vh] overflow-hidden`}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#26233b] bg-[#151423] flex items-start justify-between gap-3 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="font-silk text-xs text-white uppercase tracking-wider truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="font-chat text-[11px] text-purple-300/75 mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="p-1 rounded-sm text-purple-300/70 hover:text-white hover:bg-[#232038] cursor-pointer flex-shrink-0"
            aria-label="Cerrar ventana"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>

        {footer && (
          <div className="px-4 sm:px-5 py-3 border-t border-[#26233b] bg-[#100f1a] flex flex-wrap items-center justify-end gap-2 flex-shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export interface ClientDropdownItem {
  id: string;
  label: string;
  description?: string;
  badge?: string | number;
  icon?: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export type ClientDropdownEntry = ClientDropdownItem | "divider";

interface ClientDropdownMenuProps {
  align?: "left" | "right";
  widthClass?: string;
  items: ClientDropdownEntry[];
  renderTrigger: (ctx: { open: boolean; toggle: () => void }) => React.ReactNode;
}

export const ClientDropdownMenu: React.FC<ClientDropdownMenuProps> = ({
  align = "right",
  widthClass = "w-60",
  items,
  renderTrigger,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const toggle = () => {
    sound.playClick();
    setOpen((prev) => !prev);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      {renderTrigger({ open, toggle })}

      {open && (
        <div
          role="menu"
          className={`absolute top-full mt-1.5 ${
            align === "left" ? "left-0" : "right-0"
          } ${widthClass} bg-[#151423] border border-[#342f52] rounded-md shadow-[0_14px_36px_rgba(0,0,0,0.7)] py-1.5 z-40`}
        >
          {items.map((entry, idx) => {
            if (entry === "divider") {
              return (
                <div
                  key={`div-${idx}`}
                  className="my-1 border-t border-[#272340]"
                />
              );
            }

            return (
              <button
                key={entry.id}
                type="button"
                role="menuitem"
                disabled={entry.disabled}
                onClick={() => {
                  if (entry.disabled) return;
                  sound.playClick();
                  setOpen(false);
                  entry.onSelect();
                }}
                className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  entry.danger
                    ? "text-rose-200 hover:bg-rose-950/50"
                    : entry.active
                    ? "bg-[#231d3d] text-white"
                    : "text-purple-100 hover:bg-[#1e1b31]"
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {entry.icon && (
                    <span
                      className={`mt-0.5 flex-shrink-0 ${
                        entry.danger
                          ? "text-rose-400"
                          : entry.active
                          ? "text-emerald-300"
                          : "text-purple-300/80"
                      }`}
                    >
                      {entry.icon}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="font-chat text-xs font-medium truncate">
                      {entry.label}
                    </div>
                    {entry.description && (
                      <div className="font-chat text-[10px] text-purple-300/65 leading-snug mt-0.5">
                        {entry.description}
                      </div>
                    )}
                  </div>
                </div>

                {entry.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono flex-shrink-0 border ${
                      entry.active
                        ? "border-emerald-500/50 bg-emerald-950/60 text-emerald-200"
                        : "border-[#322d4d] bg-[#0e0d17] text-purple-300/80"
                    }`}
                  >
                    {entry.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ClientCollapsibleProps {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const ClientCollapsible: React.FC<ClientCollapsibleProps> = ({
  title,
  count,
  defaultOpen = false,
  icon,
  headerActions,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="bg-[#12111d] border border-[#28243e] rounded-md overflow-hidden">
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#141322]">
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setIsOpen((prev) => !prev);
          }}
          aria-expanded={isOpen}
          className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer group"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 text-purple-300/80 transition-transform duration-150 flex-shrink-0 ${
              isOpen ? "rotate-180" : ""
            }`}
          />
          {icon && <span className="flex-shrink-0">{icon}</span>}
          <span className="font-silk text-[10px] text-purple-100 group-hover:text-white uppercase tracking-wider truncate">
            {title}
          </span>
          {count !== undefined && (
            <span className="px-1.5 py-0.5 rounded-sm bg-[#0c0b14] border border-[#2c2745] text-[10px] font-mono text-purple-300/85">
              {count}
            </span>
          )}
        </button>

        {headerActions && (
          <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
            {headerActions}
          </div>
        )}
      </div>

      {isOpen && (
        <div className="p-3.5 border-t border-[#242038] bg-[#0f0e18]">
          {children}
        </div>
      )}
    </div>
  );
};
