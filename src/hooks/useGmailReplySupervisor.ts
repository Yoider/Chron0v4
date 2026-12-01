"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GmailReplyAlert, GmailSupervisorState } from "@/types";
import { sound } from "@/lib/audio";

export type DesktopNotificationPermissionState =
  | NotificationPermission
  | "unsupported";

export interface GmailSupervisorCheckOutcome {
  ok: boolean;
  summary: string;
  repliesDetected: number;
}

export interface GmailSupervisorControls {
  state: GmailSupervisorState | null;
  isChecking: boolean;
  lastError: string | null;
  activeToasts: GmailReplyAlert[];
  notificationPermission: DesktopNotificationPermissionState;
  syncRevision: number;
  checkNow: (companyId?: string) => Promise<GmailSupervisorCheckOutcome>;
  toggleSupervisor: () => Promise<void>;
  setIntervalSec: (seconds: number) => Promise<void>;
  requestDesktopNotifications: () => Promise<DesktopNotificationPermissionState>;
  markCompanyRead: (companyId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  dismissToast: (emailId: string) => void;
  refreshState: () => Promise<void>;
}

interface UseGmailReplySupervisorOptions {
  onOpenCompanyReply: (companyId: string) => void;
}

export function useGmailReplySupervisor({
  onOpenCompanyReply,
}: UseGmailReplySupervisorOptions): GmailSupervisorControls {
  const [state, setState] = useState<GmailSupervisorState | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [activeToasts, setActiveToasts] = useState<GmailReplyAlert[]>([]);
  const [notificationPermission, setNotificationPermission] =
    useState<DesktopNotificationPermissionState>("default");
  const [syncRevision, setSyncRevision] = useState(0);

  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const isCheckingRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const openCallbackRef = useRef(onOpenCompanyReply);

  useEffect(() => {
    openCallbackRef.current = onOpenCompanyReply;
  }, [onOpenCompanyReply]);

  const emitReplyNotifications = useCallback((newReplies: GmailReplyAlert[]) => {
    const fresh = newReplies.filter((r) => !notifiedIdsRef.current.has(r.emailId));
    if (fresh.length === 0) return;

    for (const reply of fresh) {
      notifiedIdsRef.current.add(reply.emailId);
    }

    sound.playEmailAlert();

    setActiveToasts((prev) => {
      const merged = [...fresh, ...prev];
      const deduped: GmailReplyAlert[] = [];
      const seen = new Set<string>();
      for (const item of merged) {
        if (!seen.has(item.emailId)) {
          seen.add(item.emailId);
          deduped.push(item);
        }
      }
      return deduped.slice(0, 4);
    });

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      for (const reply of fresh) {
        try {
          const notif = new Notification(`Respuesta de ${reply.companyName}`, {
            body: `${reply.fromDisplay}: ${reply.subject}${
              reply.snippet ? `\n${reply.snippet}` : ""
            }`,
            tag: `chron0v4-gmail-reply-${reply.emailId}`,
          });
          notif.onclick = () => {
            window.focus();
            openCallbackRef.current(reply.companyId);
            notif.close();
          };
        } catch {
          // Ignore environments blocking Notification constructor
        }
      }
    }
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch("/api/gmail/supervisor");
      const data = (await res.json()) as {
        success?: boolean;
        state?: GmailSupervisorState;
      };
      if (data.success && data.state) {
        setState(data.state);
      }
    } catch (err) {
      console.error("Error refreshing Gmail supervisor state:", err);
    }
  }, []);

  const checkNow = useCallback(
    async (companyId?: string): Promise<GmailSupervisorCheckOutcome> => {
      if (isCheckingRef.current) {
        return {
          ok: true,
          summary: "Revisión de Gmail ya en curso.",
          repliesDetected: 0,
        };
      }

      isCheckingRef.current = true;
      setIsChecking(true);
      setLastError(null);
      lastCheckAtRef.current = Date.now();

      try {
        const res = await fetch("/api/gmail/supervisor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(companyId ? { companyId } : {}),
        });
        const data = (await res.json()) as {
          success?: boolean;
          summary?: string;
          error?: string;
          state?: GmailSupervisorState;
          result?: {
            newMessagesLogged?: number;
            repliesDetected?: number;
            newReplies?: GmailReplyAlert[];
          };
        };

        if (!res.ok || !data.success) {
          const errText =
            data.error || "No se pudo consultar el buzón de Gmail.";
          setLastError(errText);
          if (res.status === 401) {
            void refreshState();
          }
          return { ok: false, summary: errText, repliesDetected: 0 };
        }

        if (data.state) {
          setState(data.state);
        }

        const newReplies = data.result?.newReplies ?? [];
        const newMessagesLogged = data.result?.newMessagesLogged ?? 0;
        if (newReplies.length > 0) {
          emitReplyNotifications(newReplies);
        }
        if (newMessagesLogged > 0 || newReplies.length > 0) {
          setSyncRevision((prev) => prev + 1);
        }

        return {
          ok: true,
          summary: data.summary || "Supervisor Gmail al día.",
          repliesDetected: data.result?.repliesDetected ?? 0,
        };
      } catch (err) {
        console.error("Error running Gmail supervisor check:", err);
        const msg = "Error de red comprobando respuestas en Gmail.";
        setLastError(msg);
        return { ok: false, summary: msg, repliesDetected: 0 };
      } finally {
        isCheckingRef.current = false;
        setIsChecking(false);
      }
    },
    [emitReplyNotifications, refreshState]
  );

  const patchSupervisor = useCallback(
    async (payload: {
      supervisorEnabled?: boolean;
      supervisorIntervalSec?: number;
      markReadCompanyId?: string;
      markReadEmailId?: string;
      markAllRead?: boolean;
    }) => {
      try {
        const res = await fetch("/api/gmail/supervisor", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          success?: boolean;
          state?: GmailSupervisorState;
          error?: string;
        };
        if (res.ok && data.success && data.state) {
          setState(data.state);
          setLastError(null);
        } else if (data.error) {
          setLastError(data.error);
        }
      } catch (err) {
        console.error("Error updating Gmail supervisor:", err);
      }
    },
    []
  );

  const toggleSupervisor = useCallback(async () => {
    const current = state?.supervisorEnabled ?? true;
    await patchSupervisor({ supervisorEnabled: !current });
  }, [patchSupervisor, state?.supervisorEnabled]);

  const setIntervalSec = useCallback(
    async (seconds: number) => {
      await patchSupervisor({ supervisorIntervalSec: seconds });
    },
    [patchSupervisor]
  );

  const markCompanyRead = useCallback(
    async (companyId: string) => {
      setActiveToasts((prev) => prev.filter((t) => t.companyId !== companyId));
      await patchSupervisor({ markReadCompanyId: companyId });
    },
    [patchSupervisor]
  );

  const markAllRead = useCallback(async () => {
    setActiveToasts([]);
    await patchSupervisor({ markAllRead: true });
  }, [patchSupervisor]);

  const dismissToast = useCallback((emailId: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.emailId !== emailId));
  }, []);

  const requestDesktopNotifications = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
      return "unsupported";
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "granted") {
        sound.playClick();
        new Notification("Radar Gmail Chron_0V4 activo", {
          body: "Recibirás una alerta aquí en cuanto responda una empresa.",
          tag: "chron0v4-gmail-enabled",
        });
      }
      return permission;
    } catch {
      return Notification.permission;
    }
  }, []);

  // Initial mount: read Notification permission + load lightweight DB state
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (typeof window === "undefined" || !("Notification" in window)) {
        setNotificationPermission("unsupported");
      } else {
        setNotificationPermission(Notification.permission);
      }
      void refreshState();
    });
    return () => {
      active = false;
    };
  }, [refreshState]);

  const isConnected = Boolean(state?.connected);
  const isEnabled = state?.supervisorEnabled ?? true;
  const intervalSec = state?.supervisorIntervalSec ?? 120;

  // Automatic background polling + focus/visibility check when connected & enabled
  useEffect(() => {
    if (!isConnected || !isEnabled) {
      return;
    }

    const intervalMs = Math.min(900_000, Math.max(30_000, intervalSec * 1000));
    const initialTimer = setTimeout(() => {
      void checkNow();
    }, 4000);

    const pollInterval = setInterval(() => {
      void checkNow();
    }, intervalMs);

    const maybeCheckOnResume = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      const minGap = Math.max(30_000, Math.floor(intervalMs / 2));
      if (Date.now() - lastCheckAtRef.current >= minGap) {
        void checkNow();
      }
    };

    window.addEventListener("focus", maybeCheckOnResume);
    document.addEventListener("visibilitychange", maybeCheckOnResume);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
      window.removeEventListener("focus", maybeCheckOnResume);
      document.removeEventListener("visibilitychange", maybeCheckOnResume);
    };
  }, [isConnected, isEnabled, intervalSec, checkNow]);

  return {
    state,
    isChecking,
    lastError,
    activeToasts,
    notificationPermission,
    syncRevision,
    checkNow,
    toggleSupervisor,
    setIntervalSec,
    requestDesktopNotifications,
    markCompanyRead,
    markAllRead,
    dismissToast,
    refreshState,
  };
}
