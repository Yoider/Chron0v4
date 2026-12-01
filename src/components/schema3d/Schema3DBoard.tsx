"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { SchemaOverviewResponse } from "@/types";
import { sound } from "@/lib/audio";
import { Schema3DCanvas } from "./Schema3DCanvas";
import { Schema3DInspector } from "./Schema3DInspector";
import {
  filterSchemaByCluster,
  type SchemaClusterFilter,
} from "./schemaMetadata";
import {
  ArrowLeft,
  Box,
  Compass,
  Loader2,
  Menu,
  PanelLeft,
  RefreshCw,
  RotateCw,
} from "lucide-react";

interface Schema3DBoardProps {
  isSidebarCollapsedDesktop: boolean;
  onOpenSidebarMobile: () => void;
  onExpandSidebarDesktop: () => void;
  onBackToChat: () => void;
}

export const Schema3DBoard: React.FC<Schema3DBoardProps> = ({
  isSidebarCollapsedDesktop,
  onOpenSidebarMobile,
  onExpandSidebarDesktop,
  onBackToChat,
}) => {
  const [schemaData, setSchemaData] = useState<SchemaOverviewResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cluster, setCluster] = useState<SchemaClusterFilter>("companies");
  const [selectedTableName, setSelectedTableName] = useState<string | null>(
    null
  );
  const [autoRotate, setAutoRotate] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<"orbit" | "iso">("orbit");
  const [resetSignal, setResetSignal] = useState(0);

  const fetchSchemaOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/schema/overview");
      const data: SchemaOverviewResponse & { error?: string } = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "No se pudo cargar el esquema PostgreSQL.");
        return;
      }
      setSchemaData(data);
    } catch (err) {
      console.error("Error loading 3D schema overview:", err);
      setErrorMsg("Error de red cargando esquema 3D.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void fetchSchemaOverview();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchSchemaOverview]);

  const filtered = useMemo(() => {
    if (!schemaData) {
      return { tables: [], relations: [], positions: {} };
    }
    return filterSchemaByCluster(schemaData.tables, schemaData.relations, cluster);
  }, [schemaData, cluster]);

  const selectedTable = useMemo(() => {
    if (!selectedTableName) return null;
    return filtered.tables.find((t) => t.name === selectedTableName) ?? null;
  }, [filtered.tables, selectedTableName]);

  const handleChangeCluster = (nextCluster: SchemaClusterFilter) => {
    sound.playClick();
    setCluster(nextCluster);
    setSelectedTableName(null);
    setResetSignal((n) => n + 1);
  };

  const handleSelectTable = useCallback((name: string | null) => {
    if (name) {
      sound.playClick();
    }
    setSelectedTableName(name);
  }, []);

  return (
    <div
      className="flex-1 min-w-0 h-full relative overflow-hidden flex flex-col bg-[#0c0c12]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 50% at 50% -10%, rgba(124, 58, 237, 0.2), transparent), linear-gradient(to right, rgba(255, 255, 255, 0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.025) 1px, transparent 1px)",
        backgroundSize: "100% 100%, 24px 24px, 24px 24px",
      }}
    >
      {/* Subtle 32/64-bit CRT scanline veil */}
      <div
        className="pointer-events-none absolute inset-0 z-10 opacity-20"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 3px)",
        }}
        aria-hidden="true"
      />

      {/* Top Retro 32/64-Bit HUD Toolbar */}
      <header className="relative z-20 px-4 py-3 border-b border-[#2e274d] bg-[#100f1c]/90 backdrop-blur-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenSidebarMobile}
            className="md:hidden p-1.5 text-purple-300 hover:text-white hover:bg-[#1c192d]"
            aria-label="Abrir menú"
          >
            <Menu className="w-4 h-4" />
          </button>

          {isSidebarCollapsedDesktop && (
            <button
              type="button"
              onClick={onExpandSidebarDesktop}
              className="hidden md:inline-flex p-1.5 text-purple-300 hover:text-white hover:bg-[#1c192d]"
              title="Mostrar barra lateral"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onBackToChat();
            }}
            className="cyber-btn cyber-btn-accent text-[11px] gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>← Volver al Chat</span>
          </button>

          <div className="flex items-center gap-2 pl-1">
            <Box className="w-4 h-4 text-cyan-300" />
            <h1 className="font-pixel text-[10px] sm:text-xs text-white tracking-wider glow-purple">
              ESQUEMA DB 3D
            </h1>
            <span className="pixel-tag text-[9px] border-purple-500/60 bg-[#1a1530] text-purple-200">
              {filtered.tables.length} tablas · {filtered.relations.length} rel
            </span>
          </div>
        </div>

        {/* Cluster & Camera Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleChangeCluster("companies")}
            className={`cyber-btn text-[10px] py-1 px-2.5 ${
              cluster === "companies" ? "cyber-btn-accent" : ""
            }`}
          >
            Empresas & Emailing
          </button>
          <button
            type="button"
            onClick={() => handleChangeCluster("clients")}
            className={`cyber-btn text-[10px] py-1 px-2.5 ${
              cluster === "clients" ? "cyber-btn-accent" : ""
            }`}
          >
            Clientes & Proyectos
          </button>
          <button
            type="button"
            onClick={() => handleChangeCluster("all")}
            className={`cyber-btn text-[10px] py-1 px-2.5 ${
              cluster === "all" ? "cyber-btn-accent" : ""
            }`}
          >
            Todo Chron_0V4
          </button>
          <button
            type="button"
            onClick={() => handleChangeCluster("daily")}
            className={`cyber-btn text-[10px] py-1 px-2.5 ${
              cluster === "daily" ? "cyber-btn-accent" : ""
            }`}
          >
            OS Diario
          </button>

          <span className="hidden sm:inline-block w-px h-5 bg-[#2f294d] mx-1" />

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setCameraPreset((p) => (p === "orbit" ? "iso" : "orbit"));
            }}
            className="cyber-btn text-[10px] py-1 px-2.5 gap-1"
            title="Alternar cámara 3D / Isométrica"
          >
            <Compass className="w-3 h-3 text-cyan-300" />
            <span>{cameraPreset === "iso" ? "Isométrica" : "Órbita 3D"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setAutoRotate((v) => !v);
            }}
            className={`cyber-btn text-[10px] py-1 px-2.5 gap-1 ${
              autoRotate ? "border-emerald-500/60 text-emerald-200" : ""
            }`}
          >
            <RotateCw className="w-3 h-3" />
            <span className="hidden sm:inline">
              {autoRotate ? "Auto ON" : "Auto OFF"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setSelectedTableName(null);
              setResetSignal((n) => n + 1);
            }}
            className="cyber-btn text-[10px] py-1 px-2.5"
          >
            Centrar
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              void fetchSchemaOverview();
            }}
            className="cyber-btn text-[10px] py-1 px-2.5 gap-1"
            title="Refrescar conteos reales de PostgreSQL"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* Main 3D Viewport */}
      <div className="flex-1 min-h-0 relative z-20">
        {loading && !schemaData ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-purple-200">
            <Loader2 className="w-7 h-7 animate-spin text-purple-400" />
            <span className="font-pixel text-[10px] tracking-wider">
              RENDERIZANDO ESQUEMA POSTGRESQL EN 3D...
            </span>
          </div>
        ) : errorMsg ? (
          <div className="w-full h-full flex items-center justify-center p-6">
            <div className="notion-box p-6 max-w-md text-center space-y-3">
              <p className="font-chat text-sm text-rose-300">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchSchemaOverview()}
                className="cyber-btn cyber-btn-accent text-xs"
              >
                Reintentar
              </button>
            </div>
          </div>
        ) : (
          <>
            <Schema3DCanvas
              tables={filtered.tables}
              relations={filtered.relations}
              positions={filtered.positions}
              selectedTableName={selectedTableName}
              autoRotate={autoRotate}
              cameraPreset={cameraPreset}
              resetSignal={resetSignal}
              onSelectTable={handleSelectTable}
            />

            {/* Quick Clickable Legend Strip (Bottom-Left) */}
            <div className="absolute bottom-3 left-3 z-30 max-w-xl pointer-events-auto">
              <div className="notion-box px-3 py-2 bg-[#0f0e1b]/90 backdrop-blur-sm space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {filtered.tables.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => handleSelectTable(t.name)}
                      className={`text-[10px] font-mono px-2 py-0.5 border transition-colors cursor-pointer ${
                        selectedTableName === t.name
                          ? "bg-[#23193d] text-white border-white"
                          : "bg-[#141222] text-purple-200/85 hover:text-white border-[#2c2745]"
                      }`}
                      style={{
                        borderLeft: `3px solid ${t.color}`,
                      }}
                    >
                      {t.name} ({t.rowCount})
                    </button>
                  ))}
                </div>
                <div className="text-[10px] font-mono text-purple-300/65">
                  Arrastra: orbitar 360° · Rueda: zoom · Clic derecho: desplazar · Clic en tabla: inspeccionar campos y relaciones
                </div>
              </div>
            </div>

            {/* Selected Table HUD Inspector (Right) */}
            {selectedTable && (
              <div className="absolute top-3 right-3 z-30 max-w-[92vw]">
                <Schema3DInspector
                  table={selectedTable}
                  relations={filtered.relations}
                  onClose={() => setSelectedTableName(null)}
                  onSelectTable={(targetName) => handleSelectTable(targetName)}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
