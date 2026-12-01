"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2, Lock, Mail, ShieldCheck, Terminal } from "lucide-react";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Credenciales inválidas");
      }
      router.replace(nextPath.startsWith("/") ? nextPath : "/");
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "No se pudo iniciar sesión"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0912] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        {/* Retro Brand Header */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-sm bg-[#1b1830] border-2 border-[#4d437a] shadow-[3px_3px_0_#050509] flex items-center justify-center">
              <Terminal className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <p className="font-silk text-xs text-white tracking-wider uppercase">
                CHRON_0V4
              </p>
              <p className="font-mono text-[10px] text-cyan-300/80">
                AI DAILY COPILOT // CRM
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 rounded-sm bg-[#131220] border border-[#342e52] font-mono text-[10px] text-purple-200 inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            SESIÓN DB
          </span>
        </div>

        {/* Pixel Login Window */}
        <div className="bg-[#12111d] border-2 border-[#4d437a] rounded-md shadow-[6px_6px_0_#050509] overflow-hidden">
          <div className="px-4 py-3 bg-[#171528] border-b border-[#2e284b] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-300" />
              <h1 className="font-silk text-xs text-white uppercase tracking-wider">
                Iniciar Sesión
              </h1>
            </div>
            <span className="text-[10px] font-mono text-purple-300/75">
              Acceso privado
            </span>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="px-3 py-2 rounded-sm bg-rose-950/60 border border-rose-500/60 font-mono text-xs text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block font-silk text-[10px] text-purple-200 uppercase mb-1.5"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yoider@chron0v4.local"
                  className="w-full bg-[#0c0b14] border border-[#363056] focus:border-cyan-400 rounded-sm pl-9 pr-3 py-2.5 text-xs font-mono text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block font-silk text-[10px] text-purple-200 uppercase mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#0c0b14] border border-[#363056] focus:border-cyan-400 rounded-sm pl-9 pr-3 py-2.5 text-xs font-mono text-white outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !email.trim() || !password}
              className="w-full py-2.5 px-4 rounded-sm bg-[#16272e] border-2 border-cyan-500/75 shadow-[3px_3px_0_#050509] font-silk text-[11px] text-cyan-100 hover:text-white hover:border-cyan-300 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <span>Entrar en Chron_0V4</span>
              )}
            </button>

            <div className="pt-3 border-t border-[#26223d] space-y-2">
              <button
                type="button"
                disabled
                className="w-full py-2 px-3 rounded-sm bg-[#0f0e19] border border-[#2a2542] text-purple-400/55 font-mono text-[11px] inline-flex items-center justify-center gap-2 cursor-not-allowed"
              >
                <span>Continuar con Google</span>
                <span className="px-1.5 py-0.5 rounded-sm bg-[#181529] border border-[#312b4d] text-[9px] text-purple-300/70">
                  Fase 2
                </span>
              </button>
              <p className="text-[10px] font-chat text-center text-purple-300/60">
                Puedes actualizar tu correo provisional y contraseña al entrar en{" "}
                <span className="text-cyan-300">Cuenta</span>.
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0912] text-purple-200 flex items-center justify-center font-mono text-xs">
          Cargando acceso...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
