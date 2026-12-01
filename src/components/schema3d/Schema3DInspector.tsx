"use client";

import React from "react";
import type {
  SchemaRelationMetadata,
  SchemaTableMetadata,
} from "@/types";
import { ArrowRight, Database, Key, Link2, Rows3, X } from "lucide-react";

interface Schema3DInspectorProps {
  table: SchemaTableMetadata | null;
  relations: SchemaRelationMetadata[];
  onClose: () => void;
  onSelectTable: (tableName: string) => void;
}

export const Schema3DInspector: React.FC<Schema3DInspectorProps> = ({
  table,
  relations,
  onClose,
  onSelectTable,
}) => {
  if (!table) return null;

  const connectedRelations = relations.filter(
    (r) => r.fromTable === table.name || r.toTable === table.name
  );

  return (
    <aside
      aria-label={`Inspector de tabla ${table.name}`}
      className="w-full sm:w-96 max-h-[78vh] flex flex-col notion-box-purple bg-[#110f1e]/95 backdrop-blur-md overflow-hidden animate-fade-in"
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b border-[#342a58] flex items-start justify-between gap-2"
        style={{
          borderTop: `3px solid ${table.color}`,
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Database className="w-4 h-4 flex-shrink-0" style={{ color: table.color }} />
            <h3 className="font-silk text-xs text-white tracking-wider truncate">
              {table.name}
            </h3>
            <span className="pixel-tag text-[9px] border-emerald-500/55 bg-emerald-950/70 text-emerald-200">
              {table.rowCount} filas
            </span>
          </div>
          <p className="text-[11px] font-chat text-purple-200/80 mt-1 leading-snug">
            {table.description}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 text-purple-300/75 hover:text-white cursor-pointer flex-shrink-0"
          aria-label="Cerrar inspector de tabla"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {/* Columns */}
        <div className="space-y-2">
          <div className="text-[10px] font-silk text-purple-300/80 uppercase flex items-center gap-1.5">
            <Key className="w-3 h-3 text-amber-300" />
            <span>Campos exactos ({table.columns.length})</span>
          </div>
          <div className="bg-[#0b0a13] border border-[#2a2444] divide-y divide-[#1e1a32]">
            {table.columns.map((col) => (
              <div
                key={col.name}
                className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {col.isPrimaryKey && (
                    <span className="px-1 py-0 text-[9px] bg-amber-950 border border-amber-500/60 text-amber-200">
                      PK
                    </span>
                  )}
                  {col.isForeignKey && (
                    <span className="px-1 py-0 text-[9px] bg-cyan-950 border border-cyan-500/60 text-cyan-200">
                      FK
                    </span>
                  )}
                  {col.isUnique && !col.isPrimaryKey && (
                    <span className="px-1 py-0 text-[9px] bg-purple-950 border border-purple-500/60 text-purple-200">
                      UK
                    </span>
                  )}
                  <span className="text-white truncate">{col.name}</span>
                </div>
                <span className="text-purple-300/65 text-[10px] flex-shrink-0">
                  {col.type}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Relationships */}
        <div className="space-y-2">
          <div className="text-[10px] font-silk text-purple-300/80 uppercase flex items-center gap-1.5">
            <Link2 className="w-3 h-3 text-cyan-300" />
            <span>Relaciones ({connectedRelations.length})</span>
          </div>
          {connectedRelations.length === 0 ? (
            <div className="text-[11px] font-chat text-purple-300/55 px-2">
              Tabla independiente sin claves foráneas activas en este filtro.
            </div>
          ) : (
            <div className="space-y-1.5">
              {connectedRelations.map((rel) => {
                const isSelf = rel.fromTable === rel.toTable;
                const otherTable =
                  rel.fromTable === table.name ? rel.toTable : rel.fromTable;

                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectTable(otherTable)}
                    className="w-full text-left px-2.5 py-2 bg-[#141222] hover:bg-[#1f1b38] border border-[#2d2849] hover:border-[#8b5cf6] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-white truncate">
                        <span>{rel.fromTable}.{rel.fromColumn}</span>
                        <ArrowRight className="w-3 h-3 text-purple-400 flex-shrink-0" />
                        <span>{rel.toTable}.{rel.toColumn}</span>
                      </div>
                      <div className="text-[10px] font-mono text-purple-300/65 mt-0.5">
                        {isSelf ? "Autorrelación árbol" : rel.label} · onDelete:{" "}
                        {rel.onDelete}
                      </div>
                    </div>
                    <span
                      className="pixel-tag text-[8px] flex-shrink-0"
                      style={{
                        borderColor: `${rel.color}88`,
                        color: rel.color,
                      }}
                    >
                      {rel.cardinality}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Live PostgreSQL Preview */}
        <div className="space-y-2">
          <div className="text-[10px] font-silk text-purple-300/80 uppercase flex items-center gap-1.5">
            <Rows3 className="w-3 h-3 text-emerald-300" />
            <span>Muestra en vivo ({table.previewRows.length})</span>
          </div>
          {table.previewRows.length === 0 ? (
            <div className="text-[11px] font-chat text-purple-300/55 px-2">
              Sin filas registradas aún en PostgreSQL.
            </div>
          ) : (
            <div className="space-y-1.5">
              {table.previewRows.map((row, idx) => (
                <pre
                  key={idx}
                  className="bg-[#0b0a13] border border-[#25213d] p-2 text-[10px] font-mono text-purple-100/85 overflow-x-auto leading-relaxed"
                >
                  {JSON.stringify(row, null, 2)}
                </pre>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
