"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AgentId,
  AgentProfileInfo,
  AuthUser,
  CalendarEvent,
  ClientsSummaryMetrics,
  CopilotMutationFlags,
  Habit,
  ProjectTask,
  WeeklyScheduleBundle,
} from "@/types";
import { useGlobalCopilot } from "@/hooks/useGlobalCopilot";
import { useGmailReplySupervisor } from "@/hooks/useGmailReplySupervisor";
import { MemoryDrawer } from "./MemoryDrawer";
import { WebSourcesDrawer } from "@/components/sources/WebSourcesDrawer";
import { CompaniesWorkspace } from "@/components/companies/CompaniesWorkspace";
import { ClientsWorkspace } from "@/components/clients/ClientsWorkspace";
import { WeeklyPlannerWorkspace } from "@/components/planner/WeeklyPlannerWorkspace";
import { AgentProfileModal } from "@/components/agents/AgentProfileModal";
import { AgentTopologyPanel } from "@/components/agents/AgentTopologyPanel";
import { GmailSupervisorToast } from "@/components/companies/GmailSupervisorToast";
import { Schema3DBoard } from "@/components/schema3d/Schema3DBoard";
import { AccountTeamModal } from "@/components/auth/AccountTeamModal";
import {
  Chron0v4SessionSidebar,
  type Chron0v4MainView,
} from "./Chron0v4SessionSidebar";
import { Chron0v4ChatArea } from "./Chron0v4ChatArea";
import { Chron0v4MyDayRail } from "./Chron0v4MyDayRail";
import { addDaysIso, formatLocalTodayIso } from "./dateUtils";
import { sound } from "@/lib/audio";

let optimisticHabitLogSeq = 0;

export default function Chron0v4Workspace() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [activeView, setActiveView] = useState<Chron0v4MainView>("chat");
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [focusCompanyRequest, setFocusCompanyRequest] = useState<{
    companyId: string;
    seq: number;
  } | null>(null);
  const [focusClientRequest, setFocusClientRequest] = useState<{
    clientId: string;
    seq: number;
  } | null>(null);
  const [clientsMutationSeq, setClientsMutationSeq] = useState<number>(0);
  const [plannerMutationSeq, setPlannerMutationSeq] = useState<number>(0);
  const [plannerDraftCount, setPlannerDraftCount] = useState<number>(0);
  const [clientsSummary, setClientsSummary] =
    useState<ClientsSummaryMetrics | null>(null);
  const [agentProfiles, setAgentProfiles] = useState<AgentProfileInfo[]>([]);
  const [inspectedAgentId, setInspectedAgentId] = useState<AgentId | null>(null);
  const [sourcesCompanyFilter, setSourcesCompanyFilter] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [sourcesClientFilter, setSourcesClientFilter] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [todayStr, setTodayStr] = useState<string>("");

  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState<boolean>(false);
  const [isSidebarCollapsedDesktop, setIsSidebarCollapsedDesktop] =
    useState<boolean>(false);
  const [isMyDayOpen, setIsMyDayOpen] = useState<boolean>(false);

  const fetchCurrentUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json()) as { success?: boolean; user?: AuthUser };
      if (data.success && data.user) {
        setCurrentUser(data.user);
      }
    } catch (err) {
      console.error("Error loading current user:", err);
    }
  }, [router]);

  const handleLogout = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    router.replace("/login");
    router.refresh();
  }, [router]);

  const fetchClientsSummary = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      const data = (await res.json()) as {
        success?: boolean;
        summary?: ClientsSummaryMetrics;
      };
      if (data.success && data.summary) {
        setClientsSummary(data.summary);
      }
    } catch (err) {
      console.error("Error loading clients summary:", err);
    }
  }, []);

  const fetchAgentsRegistry = useCallback(async () => {
    try {
      const res = await fetch("/api/agents/registry");
      const data = (await res.json()) as {
        success?: boolean;
        agents?: AgentProfileInfo[];
      };
      if (data.success && data.agents) {
        setAgentProfiles(data.agents);
      }
    } catch (err) {
      console.error("Error loading agents registry:", err);
    }
  }, []);

  const fetchDayContext = useCallback(async () => {
    try {
      const [habitsRes, eventsRes, tasksRes, plannerRes] = await Promise.all([
        fetch("/api/habits"),
        fetch("/api/events"),
        fetch("/api/tasks"),
        fetch("/api/planner/blocks"),
      ]);

      const [habitsData, eventsData, tasksData, plannerData] = (await Promise.all([
        habitsRes.json(),
        eventsRes.json(),
        tasksRes.json(),
        plannerRes.json(),
      ])) as [
        { success?: boolean; habits?: Habit[] },
        { success?: boolean; events?: CalendarEvent[] },
        { success?: boolean; tasks?: ProjectTask[] },
        { success?: boolean; schedule?: WeeklyScheduleBundle }
      ];

      if (habitsData.success && habitsData.habits) {
        setHabits(habitsData.habits);
      }
      if (eventsData.success && eventsData.events) {
        setEvents(eventsData.events);
      }
      if (tasksData.success && tasksData.tasks) {
        setTasks(tasksData.tasks);
      }
      if (plannerData.success && plannerData.schedule) {
        setPlannerDraftCount(plannerData.schedule.metrics.draftCount);
      }
    } catch (err) {
      console.error("Error loading Chron_0V4 daily context:", err);
    }
  }, []);

  const handleOpenCompanyReply = useCallback((companyId: string) => {
    setActiveView("companies");
    setFocusCompanyRequest((prev) => ({
      companyId,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleOpenClientFromNav = useCallback((clientId: string) => {
    setActiveView("clients");
    setFocusClientRequest((prev) => ({
      clientId,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const gmailSupervisor = useGmailReplySupervisor({
    onOpenCompanyReply: handleOpenCompanyReply,
  });
  const { refreshState: refreshGmailSupervisorState } = gmailSupervisor;

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setTodayStr(formatLocalTodayIso());
      if (typeof window !== "undefined") {
        setIsMyDayOpen(window.innerWidth >= 900);
        const params = new URLSearchParams(window.location.search);
        const requestedView = params.get("view");
        if (requestedView === "companies") {
          setActiveView("companies");
        } else if (requestedView === "planner") {
          setActiveView("planner");
        } else if (requestedView === "clients") {
          setActiveView("clients");
        } else if (requestedView === "agents-topology") {
          setActiveView("agents-topology");
        } else if (requestedView === "schema-3d") {
          setActiveView("schema-3d");
        }
        const gmailParam = params.get("gmail");
        const gmailError = params.get("gmail_error");
        if (gmailParam === "connected") {
          setActiveView("companies");
          setOauthNotice("Gmail conectado correctamente para enviar y sincronizar correos.");
          void refreshGmailSupervisorState();
          window.history.replaceState(null, "", "/?view=companies");
        } else if (gmailError) {
          setActiveView("companies");
          setOauthNotice(`No se pudo conectar Gmail: ${gmailError}`);
          window.history.replaceState(null, "", "/?view=companies");
        }
      }
      void fetchCurrentUser();
      void fetchDayContext();
      void fetchClientsSummary();
      void fetchAgentsRegistry();
    });
    const timer = window.setInterval(() => {
      if (!active) return;
      const nextToday = formatLocalTodayIso();
      setTodayStr((prev) => (prev === nextToday ? prev : nextToday));
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    fetchCurrentUser,
    fetchDayContext,
    fetchClientsSummary,
    fetchAgentsRegistry,
    refreshGmailSupervisorState,
  ]);

  const handleDataMutated = useCallback(
    (flags: CopilotMutationFlags) => {
      if (
        flags.habitsMutated ||
        flags.eventsMutated ||
        flags.tasksMutated ||
        flags.plannerMutated
      ) {
        void fetchDayContext();
        setPlannerMutationSeq((n) => n + 1);
      }
      if (flags.clientsMutated) {
        void fetchClientsSummary();
        setClientsMutationSeq((n) => n + 1);
      }
    },
    [fetchDayContext, fetchClientsSummary]
  );

  const copilot = useGlobalCopilot({
    activeTab: "overview",
    startOnWelcome: true,
    onDataMutated: handleDataMutated,
  });

  const handleToggleHabit = async (habitId: string, date: string) => {
    optimisticHabitLogSeq += 1;
    const tempId = `temp-chron-log-${optimisticHabitLogSeq}`;

    setHabits((prev) =>
      prev.map((habit) => {
        if (habit.id !== habitId) return habit;
        const exists = habit.logs.find((l) => l.date === date);
        let updatedLogs;
        if (exists) {
          updatedLogs = exists.completed
            ? habit.logs.filter((l) => l.date !== date)
            : habit.logs.map((l) =>
                l.date === date ? { ...l, completed: true } : l
              );
        } else {
          updatedLogs = [
            ...habit.logs,
            {
              id: tempId,
              habitId,
              date,
              completed: true,
              createdAt: new Date().toISOString(),
            },
          ];
        }
        return { ...habit, logs: updatedLogs };
      })
    );

    try {
      await fetch("/api/habits/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ habitId, date }),
      });
      void fetchDayContext();
    } catch (err) {
      console.error("Error toggling habit from Mi Día:", err);
      void fetchDayContext();
    }
  };

  const handleToggleTaskDone = async (task: ProjectTask) => {
    const nextStatus = task.status === "DONE" ? "TODO" : "DONE";
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );

    try {
      await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id, status: nextStatus }),
      });
      void fetchDayContext();
    } catch (err) {
      console.error("Error updating task from Mi Día:", err);
      void fetchDayContext();
    }
  };

  const totalXp = habits.reduce((acc, habit) => {
    const completions = habit.logs.filter((l) => l.completed).length;
    return acc + completions * (habit.xpReward || 15);
  }, 0);

  const habitsDoneCount = habits.filter(
    (h) => todayStr && h.logs.some((l) => l.date === todayStr && l.completed)
  ).length;
  const pendingTasksCount = tasks.filter((t) => t.status !== "DONE").length;
  const weekLimitIso = addDaysIso(todayStr, 7);
  const upcomingWeekEventsCount = events.filter(
    (ev) => !todayStr || (ev.date >= todayStr && ev.date <= weekLimitIso)
  ).length;

  const activeSessionTitle =
    copilot.sessions.find((s) => s.id === copilot.activeSessionId)?.title ??
    null;

  return (
    <div className="h-screen w-full overflow-hidden flex bg-[#0c0c12] text-[#e2e0ed]">
      <Chron0v4SessionSidebar
        activeView={activeView}
        sessions={copilot.sessions}
        activeSessionId={copilot.activeSessionId}
        memoryCount={copilot.memoryFacts.length}
        sourcesCount={copilot.webSources.length}
        clientsPendingCount={
          (clientsSummary?.pendingDeliverablesCount ?? 0) +
          (clientsSummary?.freeTrialCount ?? 0)
        }
        plannerDraftCount={plannerDraftCount}
        unreadRepliesCount={gmailSupervisor.state?.unreadRepliesCount ?? 0}
        supervisorConnected={Boolean(gmailSupervisor.state?.connected)}
        supervisorEnabled={gmailSupervisor.state?.supervisorEnabled ?? true}
        supervisorIntervalSec={gmailSupervisor.state?.supervisorIntervalSec ?? 120}
        isCheckingGmail={gmailSupervisor.isChecking}
        onQuickCheckGmail={() => {
          void gmailSupervisor.checkNow();
        }}
        isOpenMobile={isSidebarOpenMobile}
        isCollapsedDesktop={isSidebarCollapsedDesktop}
        onChangeView={setActiveView}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        onToggleCollapseDesktop={() => setIsSidebarCollapsedDesktop(true)}
        onNewChat={copilot.startNewWelcomeDraft}
        onSelectSession={(id) => {
          void copilot.handleSelectSession(id);
        }}
        onDeleteSession={copilot.handleDeleteSession}
        onOpenMemory={copilot.openMemory}
        onOpenSources={() => {
          setSourcesCompanyFilter(null);
          setSourcesClientFilter(null);
          copilot.openSources();
        }}
        currentUser={currentUser}
        onOpenAccountModal={() => setIsAccountModalOpen(true)}
        onLogout={() => {
          void handleLogout();
        }}
      />

      {activeView === "planner" ? (
        <WeeklyPlannerWorkspace
          todayStr={todayStr}
          habits={habits}
          tasks={tasks}
          isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
          externalMutationRevision={plannerMutationSeq}
          onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
          onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
          onToggleHabit={handleToggleHabit}
          onToggleTaskDone={handleToggleTaskDone}
          onPlannerDataMutated={handleDataMutated}
          onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
        />
      ) : activeView === "companies" ? (
        <CompaniesWorkspace
          isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
          onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
          onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
          oauthNotice={oauthNotice}
          supervisor={gmailSupervisor}
          focusCompanyRequest={focusCompanyRequest}
          webSources={copilot.webSources}
          onRefreshWebSources={copilot.fetchWebSources}
          onSaveCitation={copilot.handleSaveWebSource}
          onOpenSourcesForCompany={(company) => {
            setSourcesClientFilter(null);
            setSourcesCompanyFilter(company);
            copilot.openSources();
          }}
          onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
        />
      ) : activeView === "clients" ? (
        <ClientsWorkspace
          isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
          onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
          onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
          focusClientRequest={focusClientRequest}
          webSources={copilot.webSources}
          onRefreshWebSources={copilot.fetchWebSources}
          onSaveCitation={copilot.handleSaveWebSource}
          onOpenSourcesForClient={(client) => {
            setSourcesCompanyFilter(null);
            setSourcesClientFilter(client);
            copilot.openSources();
          }}
          onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
          onSummaryUpdated={setClientsSummary}
          externalMutationRevision={clientsMutationSeq}
        />
      ) : activeView === "agents-topology" ? (
        <AgentTopologyPanel
          isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
          onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
          onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
          onBackToChat={() => setActiveView("chat")}
          onDataMutatedFromProbe={(flags) => handleDataMutated(flags)}
        />
      ) : activeView === "schema-3d" ? (
        <Schema3DBoard
          isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
          onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
          onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
          onBackToChat={() => setActiveView("chat")}
        />
      ) : (
        <>
          <Chron0v4ChatArea
            activeSessionId={copilot.activeSessionId}
            activeSessionTitle={activeSessionTitle}
            messages={copilot.messages}
            memoryCount={copilot.memoryFacts.length}
            todayStr={todayStr}
            habitsDoneCount={habitsDoneCount}
            habitsTotalCount={habits.length}
            pendingTasksCount={pendingTasksCount}
            upcomingWeekEventsCount={upcomingWeekEventsCount}
            isLoadingMessages={copilot.isLoadingMessages}
            isSending={copilot.isSendingChat}
            errorMsg={copilot.chatError}
            bannerMsg={copilot.copilotBanner}
            inputText={copilot.chatInputText}
            focusTrigger={copilot.chatFocusTrigger}
            isSidebarCollapsedDesktop={isSidebarCollapsedDesktop}
            isMyDayOpen={isMyDayOpen}
            webSearchEnabled={copilot.webSearchEnabled}
            isTogglingWebSearch={copilot.isTogglingWebSearch}
            savedSources={copilot.webSources}
            voice={{
              voiceEngine: copilot.voice.voiceEngine,
              voiceStatus: copilot.voice.voiceStatus,
              voiceLanguage: copilot.voice.voiceLanguage,
              isMicMuted: copilot.voice.isMicMuted,
              autoSpeakReplies: copilot.voice.autoSpeakReplies,
              liveUserTranscript: copilot.voice.liveUserTranscript,
              liveAssistantTranscript: copilot.voice.liveAssistantTranscript,
              voiceNotice: copilot.voice.voiceNotice,
              onToggleVoiceCall: () => {
                void copilot.voice.startVoiceConversation();
              },
              onToggleMicMute: copilot.voice.toggleMicMute,
              onInterruptSpeech: copilot.voice.interruptAssistantSpeech,
              onChangeVoiceLanguage: copilot.voice.setVoiceLanguage,
              onToggleAutoSpeak: () => {
                sound.playClick();
                copilot.voice.setAutoSpeakReplies((prev) => !prev);
              },
            }}
            onOpenSidebarMobile={() => setIsSidebarOpenMobile(true)}
            onExpandSidebarDesktop={() => setIsSidebarCollapsedDesktop(false)}
            onToggleMyDay={() => setIsMyDayOpen((prev) => !prev)}
            onOpenMemory={copilot.openMemory}
            onToggleWebSearch={() => {
              void copilot.handleToggleWebSearch();
            }}
            onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
            onSaveCitation={copilot.handleSaveWebSource}
            onInputTextChange={copilot.setChatInputText}
            onSendMessage={copilot.handleSendChatMessage}
          />

          <Chron0v4MyDayRail
            isOpen={isMyDayOpen}
            habits={habits}
            events={events}
            tasks={tasks}
            clientsSummary={clientsSummary}
            todayStr={todayStr}
            totalXp={totalXp}
            onClose={() => setIsMyDayOpen(false)}
            onToggleHabit={handleToggleHabit}
            onToggleTaskDone={handleToggleTaskDone}
            onAskChronPrompt={(prompt) => {
              void copilot.handleSendChatMessage(prompt);
            }}
            onOpenClient={handleOpenClientFromNav}
            onOpenClientsTab={() => setActiveView("clients")}
            onOpenPlannerTab={() => setActiveView("planner")}
            onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
          />
        </>
      )}

      {copilot.isMemoryOpen && (
        <MemoryDrawer
          facts={copilot.memoryFacts}
          onClose={copilot.closeMemory}
          onAddFact={copilot.handleAddMemoryFact}
          onDeleteFact={copilot.handleDeleteMemoryFact}
        />
      )}

      {copilot.isSourcesOpen && (
        <WebSourcesDrawer
          sources={copilot.webSources}
          companyFilterId={sourcesCompanyFilter?.id ?? null}
          companyFilterName={sourcesCompanyFilter?.name ?? null}
          clientFilterId={sourcesClientFilter?.id ?? null}
          clientFilterName={sourcesClientFilter?.name ?? null}
          onOpenAgentProfile={(agentId) => setInspectedAgentId(agentId)}
          onClose={() => {
            setSourcesCompanyFilter(null);
            setSourcesClientFilter(null);
            copilot.closeSources();
          }}
          onSaveSource={copilot.handleSaveWebSource}
          onDeleteSource={copilot.handleDeleteWebSource}
          onCreateRelation={copilot.handleCreateSourceRelation}
          onDeleteRelation={copilot.handleDeleteSourceRelation}
        />
      )}

      {inspectedAgentId &&
        (() => {
          const found = agentProfiles.find((a) => a.id === inspectedAgentId);
          return found ? (
            <AgentProfileModal
              agent={found}
              onClose={() => setInspectedAgentId(null)}
              onOpenTopology={() => setActiveView("agents-topology")}
            />
          ) : null;
        })()}

      <GmailSupervisorToast
        toasts={gmailSupervisor.activeToasts}
        onOpenCompany={handleOpenCompanyReply}
        onDismiss={gmailSupervisor.dismissToast}
      />

      {currentUser && (
        <AccountTeamModal
          key={`${currentUser.id}-${isAccountModalOpen ? "open" : "closed"}`}
          open={isAccountModalOpen}
          currentUser={currentUser}
          onClose={() => setIsAccountModalOpen(false)}
          onUserUpdated={(updated) => setCurrentUser(updated)}
        />
      )}
    </div>
  );
}
