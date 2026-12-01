"use client";

import React, { useState } from "react";
import type { WebCitation, WebSource } from "@/types";
import { BookmarkCheck, BookmarkPlus, ExternalLink, Globe } from "lucide-react";

interface WebCitationsBarProps {
  citationsJson?: string | null;
  savedSources: WebSource[];
  companyId?: string | null;
  sessionId?: string | null;
  onSaveCitation: (input: {
    url: string;
    title?: string;
    companyId?: string | null;
    sessionId?: string | null;
  }) => Promise<WebSource | null>;
}

export function parseWebCitations(raw: string | null | undefined): WebCitation[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WebCitation[]) : [];
  } catch {
    return [];
  }
}

export const WebCitationsBar: React.FC<WebCitationsBarProps> = ({
  citationsJson,
  savedSources,
  companyId,
  sessionId,
  onSaveCitation,
}) => {
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const citations = parseWebCitations(citationsJson);
  if (citations.length === 0) return null;

  const savedUrlSet = new Set(savedSources.map((s) => s.url));

  const handleSave = async (c: WebCitation) => {
    setSavingUrl(c.url);
    try {
      await onSaveCitation({
        url: c.url,
        title: c.title,
        companyId: companyId ?? null,
        sessionId: sessionId ?? null,
      });
    } finally {
      setSavingUrl(null);
    }
  };

  return (
    <div className="mt-3 pt-2.5 border-t border-[#292442] space-y-1.5">
      <div className="text-[10px] font-silk text-cyan-300/85 uppercase flex items-center gap-1.5">
        <Globe className="w-3 h-3" />
        <span>Fuentes consultadas en la web ({citations.length})</span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {citations.map((c) => {
          const isSaved = savedUrlSet.has(c.url);
          const isSaving = savingUrl === c.url;

          return (
            <div
              key={c.url}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-sm bg-[#0f1320] border border-cyan-500/35 text-[11px] font-chat"
            >
              <a
                href={c.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-cyan-200 hover:text-white max-w-[200px] truncate"
                title={c.url}
              >
                <span className="truncate">{c.title || c.domain}</span>
                <ExternalLink className="w-2.5 h-2.5 flex-shrink-0" />
              </a>

              <button
                type="button"
                disabled={isSaved || isSaving}
                onClick={() => void handleSave(c)}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-mono border cursor-pointer disabled:cursor-default ${
                  isSaved
                    ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-200"
                    : "bg-[#1a1830] hover:bg-[#252145] border-[#3b3463] text-purple-200 hover:text-white"
                }`}
                title={
                  isSaved
                    ? "Fuente guardada en Biblioteca Web"
                    : "Guardar en Biblioteca de Fuentes Web"
                }
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-2.5 h-2.5" />
                    <span>Guardada</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-2.5 h-2.5" />
                    <span>{isSaving ? "..." : "+ Guardar"}</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
