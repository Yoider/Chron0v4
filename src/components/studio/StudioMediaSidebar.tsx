"use client";

import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import type { ContentAsset } from "@/types";
import type {
  StudioClip,
  StudioFilterPreset,
  StudioTransition,
} from "@/lib/studio/compositionTypes";

interface StudioMediaSidebarProps {
  assets: ContentAsset[];
  leftTab: "media" | "tools";
  selectedClip: StudioClip | null;
  shareToken: string | null;
  mobileVisible: boolean;
  onSelectTab: (tab: "media" | "tools") => void;
  onAddAssetToTrack: (asset: ContentAsset, trackId: "V1" | "O1") => void;
  onUpdateSelectedClip: (patch: Partial<StudioClip>) => void;
}

interface SidebarMediaRowProps {
  asset: ContentAsset;
  thumbSrc: string;
  onAdd: (asset: ContentAsset, trackId: "V1" | "O1") => void;
}

const SidebarMediaRow = memo(function SidebarMediaRow({
  asset,
  thumbSrc,
  onAdd,
}: SidebarMediaRowProps) {
  const isVideo = asset.mediaKind === "VIDEO";
  const [posterFailed, setPosterFailed] = useState(false);

  return (
    <div
      style={{ contentVisibility: "auto", containIntrinsicSize: "52px" }}
      className="flex items-center gap-2 p-1.5 rounded-[6px] bg-[#211e27] hover:bg-[#2c2832] border border-[#4a454d] transition-colors"
    >
      <div className="w-9 h-9 rounded-[4px] overflow-hidden bg-[#07050c] shrink-0 flex items-center justify-center relative">
        {isVideo && posterFailed ? (
          <span className="material-symbols-outlined text-[18px] text-[#d7bdec] ms-fill">
            movie
          </span>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbSrc}
              alt={asset.fileName}
              loading="lazy"
              decoding="async"
              onError={isVideo ? () => setPosterFailed(true) : undefined}
              className="w-full h-full object-cover"
            />
            {isVideo && (
              <span className="absolute bottom-0.5 right-0.5 px-1 rounded-[2px] bg-[#07050c]/85 text-[8px] font-mono text-[#d7bdec]">
                MP4
              </span>
            )}
          </>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p
          className="stitch-data-mono text-[#e7e0ec] truncate"
          title={asset.fileName}
        >
          {asset.fileName}
        </p>
        <div className="flex items-center gap-1.5 mt-0.5">
          <button
            type="button"
            onClick={() => onAdd(asset, "V1")}
            className="px-1.5 py-0.5 rounded-[4px] bg-[#1b082d] border border-[#4a454d] text-[#d7bdec] stitch-label-micro uppercase cursor-pointer hover:brightness-110"
          >
            + V1
          </button>
          {!isVideo && (
            <button
              type="button"
              onClick={() => onAdd(asset, "O1")}
              className="px-1.5 py-0.5 rounded-[4px] bg-[#261c3d] border border-[#4a454d] text-[#d2c1d6] stitch-label-micro uppercase cursor-pointer"
            >
              + Capa
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export const StudioMediaSidebar = memo(function StudioMediaSidebar({
  assets,
  leftTab,
  selectedClip,
  shareToken,
  mobileVisible,
  onSelectTab,
  onAddAssetToTrack,
  onUpdateSelectedClip,
}: StudioMediaSidebarProps) {
  const [mediaQuery, setMediaQuery] = useState("");
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const normalizedQuery = mediaQuery.trim().toLowerCase();
  const filteredAssets = useMemo(() => {
    if (!normalizedQuery) return assets;
    return assets.filter((a) =>
      a.fileName.toLowerCase().includes(normalizedQuery)
    );
  }, [assets, normalizedQuery]);

  const [batchState, setBatchState] = useState<{ key: string; limit: number }>({
    key: normalizedQuery,
    limit: 30,
  });
  const visibleLimit =
    batchState.key === normalizedQuery ? batchState.limit : 30;

  useEffect(() => {
    const node = loadMoreRef.current;
    if (leftTab !== "media" || !node || visibleLimit >= filteredAssets.length) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setBatchState((prev) => ({
            key: normalizedQuery,
            limit: (prev.key === normalizedQuery ? prev.limit : 30) + 30,
          }));
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [leftTab, normalizedQuery, visibleLimit, filteredAssets.length]);

  const buildThumbUrl = (assetId: string) => {
    const params = new URLSearchParams({ thumb: "sm" });
    if (shareToken) params.set("shareToken", shareToken);
    return `/api/media/${assetId}?${params.toString()}`;
  };

  return (
    <aside
      className={`${
        mobileVisible ? "flex flex-1" : "hidden"
      } lg:flex lg:flex-none lg:w-[var(--studio-left-w)] shrink-0 bg-[#1d1a23] flex-col min-h-0 overflow-hidden`}
    >
      <div className="flex items-center px-3 pt-2 gap-4 bg-[#211e27] border-b border-[#4a454d] shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab("media")}
          className={`pb-2 stitch-headline-sm uppercase cursor-pointer ${
            leftTab === "media"
              ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
              : "text-[#ccc4ce] hover:text-[#e7e0ec]"
          }`}
        >
          Medios ({assets.length})
        </button>
        <button
          type="button"
          onClick={() => onSelectTab("tools")}
          className={`pb-2 stitch-headline-sm uppercase cursor-pointer ${
            leftTab === "tools"
              ? "text-[#e7e0ec] border-b-2 border-[#d7bdec]"
              : "text-[#ccc4ce] hover:text-[#e7e0ec]"
          }`}
        >
          Herramientas
        </button>
      </div>

      {leftTab === "media" ? (
        <div className="flex-1 min-h-0 flex flex-col p-2.5 gap-2 overflow-hidden">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#100d15] border border-[#4a454d]">
            <span className="material-symbols-outlined text-[15px] text-[#ccc4ce]">
              search
            </span>
            <input
              type="text"
              value={mediaQuery}
              onChange={(e) => setMediaQuery(e.target.value)}
              placeholder="Buscar archivos en carpeta..."
              className="bg-transparent w-full stitch-body-sm text-[#e7e0ec] placeholder-[#9c8bb8] outline-none"
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
            {filteredAssets.slice(0, visibleLimit).map((asset) => (
              <SidebarMediaRow
                key={asset.id}
                asset={asset}
                thumbSrc={buildThumbUrl(asset.id)}
                onAdd={onAddAssetToTrack}
              />
            ))}
            {visibleLimit < filteredAssets.length && (
              <div
                ref={loadMoreRef}
                className="py-2 text-center stitch-data-mono text-[#ccc4ce]"
              >
                Cargando ({visibleLimit}/{filteredAssets.length})...
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          {!selectedClip ? (
            <p className="stitch-body-sm text-[#ccc4ce]">
              Selecciona un clip en el timeline inferior para editar recortes, velocidad, filtros o texto.
            </p>
          ) : (
            <>
              <div className="p-2.5 rounded-[6px] bg-[#211e27] border border-[#4a454d]">
                <span className="stitch-label-micro uppercase text-[#d1c5b6]">
                  Clip seleccionado ({selectedClip.trackId})
                </span>
                <p className="stitch-data-mono text-[#e7e0ec] truncate mt-0.5">
                  {selectedClip.label}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                    Inicio (s)
                  </span>
                  <input
                    type="number"
                    step="0.2"
                    min={0}
                    value={selectedClip.startSec}
                    onChange={(e) =>
                      onUpdateSelectedClip({
                        startSec: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                  />
                </label>
                <label className="block">
                  <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                    Duración (s)
                  </span>
                  <input
                    type="number"
                    step="0.2"
                    min={0.3}
                    value={selectedClip.durationSec}
                    onChange={(e) =>
                      onUpdateSelectedClip({
                        durationSec: Math.max(0.3, Number(e.target.value)),
                      })
                    }
                    className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1 stitch-data-mono text-[#e7e0ec]"
                  />
                </label>
              </div>

              {selectedClip.kind === "text" ? (
                <div className="space-y-2.5">
                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Texto / Subtítulo
                    </span>
                    <textarea
                      rows={3}
                      value={selectedClip.textContent ?? ""}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          textContent: e.target.value,
                          label: e.target.value.slice(0, 24) || "Texto",
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] p-2 stitch-body-sm text-[#e7e0ec]"
                    />
                  </label>
                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Posición vertical ({selectedClip.yPercent ?? 76}%)
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      value={selectedClip.yPercent ?? 76}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          yPercent: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 accent-[#d7bdec]"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Filtro de Color
                    </span>
                    <select
                      value={selectedClip.filter}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          filter: e.target.value as StudioFilterPreset,
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                    >
                      <option value="none">Natural</option>
                      <option value="dark-fantasy">Dark-Fantasy</option>
                      <option value="cinematic-warm">Cinematic Warm</option>
                      <option value="nocturno">Nocturno</option>
                      <option value="bw">Blanco y Negro</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Velocidad ({selectedClip.speed}x)
                    </span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={selectedClip.speed}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          speed: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 accent-[#d7bdec]"
                    />
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Transición entrada
                    </span>
                    <select
                      value={selectedClip.transitionIn}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          transitionIn: e.target.value as StudioTransition,
                        })
                      }
                      className="w-full mt-1 bg-[#100d15] border border-[#4a454d] rounded-[6px] px-2 py-1.5 stitch-body-sm text-[#e7e0ec]"
                    >
                      <option value="none">Ninguna</option>
                      <option value="fade">Fade</option>
                      <option value="zoom">Zoom</option>
                      <option value="slide">Slide</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="stitch-label-micro uppercase text-[#ccc4ce]">
                      Volumen ({Math.round(selectedClip.volume * 100)}%)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedClip.volume}
                      onChange={(e) =>
                        onUpdateSelectedClip({
                          volume: Number(e.target.value),
                        })
                      }
                      className="w-full mt-1 accent-[#d7bdec]"
                    />
                  </label>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
});
