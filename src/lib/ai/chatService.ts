import {
  GoogleGenAI,
  createPartFromFunctionResponse,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import { prisma } from "@/lib/prisma";
import { getGmailConnectionStatus } from "@/lib/gmail/gmailClient";
import {
  findCompanyByIdOrName,
  getCompanyDetail,
  listCompanies,
} from "@/lib/companies/companyService";
import {
  findClientByIdOrName,
  getClientDetail,
  getClientsSummaryMetrics,
  listClients,
} from "@/lib/clients/clientService";
import { listWebSources } from "@/lib/sources/sourceService";
import { getLeadsSummary } from "@/lib/networking/leadService";
import {
  addDaysIso,
  formatCalendarDateIso,
  formatLocalTimeHHMM,
  formatLocalTodayIso,
  formatWeekdayAndDateEs,
  isExtendedNightShiftWindow,
  OPERATIONAL_DAY_CUTOFF_HOUR,
} from "@/components/chron0v4/dateUtils";
import { getWeeklySchedule } from "@/lib/planner/plannerService";
import type {
  ActiveTab,
  AgentId,
  ClientsSummaryMetrics,
  GmailConnectionStatus,
  LeadsSummaryMetrics,
  ToolActionLog,
  WebCitation,
} from "@/types";
import { getAgentProfile } from "./agentRegistry";
import {
  finishAgentRun,
  recordAgentToolCall,
  startAgentRun,
} from "./agentTelemetry";
import {
  executeNetworkingTool,
  getToolsForAgent,
  type DelegationRequestArgs,
  type ExecutedToolResult,
} from "./geminiTools";
import { ensureMemorySeeded, getActiveMemoryFacts } from "./memorySeed";

const MAX_HISTORY_MESSAGES = 20;
const MAX_TOOL_ITERATIONS = 5;

const SPACE_LABELS: Record<ActiveTab, string> = {
  overview: "Chron_0V4 — Copiloto Diario y Semanal",
  "operations-2": "Operaciones 2.0 (Tablero de Herramientas y Tareas)",
  habits: "Matriz de Hábitos",
  calendar: "Calendario Mensual",
  "drop-mind": "Drop Mind AI",
  networking: "Networking & AI Hub (Kanban de Contactos)",
};

interface OsSnapshotContext {
  activeTab: ActiveTab;
  todayIso: string;
  tomorrowIso: string;
  calendarTodayIso: string;
  localTimeHHMM: string;
  isNightWindow: boolean;
  totalXp: number;
  level: number;
  pendingTasksCount: number;
  doneTasksCount: number;
  topPendingTasks: Array<{ title: string; priority: string; status: string; category: string }>;
  habitsTotal: number;
  habitsDoneToday: number;
  habitsList: Array<{ title: string; doneToday: boolean }>;
  upcomingEvents: Array<{ title: string; date: string; startTime: string | null; category: string }>;
  totalDrops: number;
  recentDrops: Array<{ rawInput: string; category: string }>;
  plannerSummary: {
    blocksTodayCount: number;
    blocksTomorrowCount: number;
    draftBlocksCount: number;
    hasDailyReviewToday: boolean;
    previewBlocks: Array<{
      date: string;
      startTime: string;
      endTime: string;
      spansMidnight: boolean;
      title: string;
      status: string;
      category: string;
    }>;
  };
}

type ActiveCompanyDossier = Awaited<ReturnType<typeof getCompanyDetail>>;
type ActiveClientDossier = Awaited<ReturnType<typeof getClientDetail>>;
type SavedWebSourceItem = Awaited<ReturnType<typeof listWebSources>>[number];

function formatWebModeAndSourcesBlock(
  webSearchEnabled: boolean,
  savedSources: SavedWebSourceItem[]
): string {
  const sourcesLines =
    savedSources.length > 0
      ? savedSources
          .slice(0, 10)
          .map(
            (s) =>
              `  * [${s.id}] "${s.title}" (${s.domain}) -> ${s.url}${
                s.company ? ` · Empresa: ${s.company.name}` : ""
              }${s.summary ? ` · Resumen: ${s.summary.slice(0, 140)}` : ""}`
          )
          .join("\n")
      : "  (Todavía no hay fuentes web guardadas.)";

  return `
## BÚSQUEDA WEB POR SESIÓN Y BIBLIOTECA DE FUENTES (WebSource)
- **Estado del interruptor Web en este chat:** ${
    webSearchEnabled
      ? "**ACTIVO (`ON`)** — Tienes disponible la herramienta `searchWeb` para buscar información actualizada en Google Search y citar URLs reales."
      : "**DESACTIVADO (`OFF`)** — No tienes acceso a `searchWeb` en esta conversación. Si Yoider pide noticias, precios o datos recientes de Internet, indícale amablemente que active el botón **Web** junto al cuadro de texto."
  }
- Siempre puedes usar \`searchSavedSources\` para consultar fuentes ya almacenadas en cualquier chat, \`saveWebSource\` para guardar una fuente relevante y \`linkWebSources\` para relacionar dos fuentes entre sí.
- Fuentes web guardadas más recientes (${savedSources.length}):
${sourcesLines}`;
}

function formatCompanyDossierBlock(company: ActiveCompanyDossier): string {
  if (!company) return "";

  const contactsBlock =
    company.contacts.length > 0
      ? company.contacts
          .map(
            (c) =>
              `  * [${c.id}] ${c.name}${c.role ? ` (${c.role})` : ""}${
                c.isPrimary ? " ★ PRINCIPAL" : ""
              } · Email: ${c.email || "sin email"}${
                c.phone ? ` · Tel: ${c.phone}` : ""
              }`
          )
          .join("\n")
      : "  (Sin contactos registrados todavía en CompanyContact.)";

  const nodesSlice = company.contextNodes.slice(-20);
  const treeBlock =
    nodesSlice.length > 0
      ? nodesSlice
          .map(
            (n) =>
              `  * [${n.id}] ${n.occurredAt.toISOString().slice(0, 10)} · (${n.nodeType} · ${n.source}${
                n.parentId ? ` · hijo de ${n.parentId}` : ""
              }) **${n.title}**: ${n.description.slice(0, 260)}`
          )
          .join("\n")
      : "  (Sin nodos en el Árbol Temporal todavía.)";

  const emailsSlice = company.emails.slice(-10);
  const emailsBlock =
    emailsSlice.length > 0
      ? emailsSlice
          .map(
            (em) =>
              `  * [${em.id}] ${em.direction} · Para/De: ${
                em.direction === "INBOUND" ? em.fromEmail || "entrante" : em.toEmail || "sin destino"
              } · Asunto: "${em.subject}" · Resumen: ${em.body
                .replace(/\s+/g, " ")
                .slice(0, 220)}`
          )
          .join("\n")
      : "  (Sin correos ni borradores en CompanyEmail todavía.)";

  return `
## DOSSIER ACTIVO DE EMPRESA EN FOCALIZACIÓN (ID: ${company.id})
- **Empresa:** ${company.name} [${company.tier} · ${company.status}]
- **Sector / Stack:** ${company.sector || "N/A"} · ${company.techStack || "N/A"}
- **Resumen General:** ${company.generalSummary || "(Sin resumen aún)"}

### Contactos Registrados (CompanyContact — relación 1:N)
${contactsBlock}

### Árbol Temporal de Contexto (CompanyContextNode — últimos ${nodesSlice.length})
${treeBlock}

### Historial de Correos y Borradores (CompanyEmail — últimos ${emailsSlice.length})
${emailsBlock}

### Instrucciones Específicas para esta Empresa
- Usa \`saveCompanyEmailDraft\` (pasando \`companyId: "${company.id}"\`, y el \`contactId\` o \`toEmail\` elegido) cada vez que Yoider te pida redactar o mejorar un correo, **NUNCA** envíes correos autónomamente (indícale que lo revise y pulse manualmente "Enviar correo por Gmail").
- Usa \`upsertCompanyContact\` si menciona nuevos contactos de RRHH, CTO u otros emails.
- Usa \`addCompanyContextNode\` para registrar hitos, llamadas o actualizar un resumen evolutivo en el Árbol Temporal.`;
}

function formatClientDossierBlock(client: ActiveClientDossier): string {
  if (!client) return "";

  const proposalsBlock =
    client.proposals.length > 0
      ? client.proposals
          .slice(0, 4)
          .map((p) => {
            const plansSummary = p.plans
              .map((pl) => `${pl.name}: ${pl.priceEur} EUR`)
              .join(" | ");
            return `  * [${p.id}] v${p.version} · "${p.title}" [${p.status}]${
              plansSummary ? ` · Planes: ${plansSummary}` : ""
            }`;
          })
          .join("\n")
      : "  (Sin propuestas guardadas todavía en ClientProposal.)";

  const deliverablesBlock =
    client.deliverables.length > 0
      ? client.deliverables
          .slice(0, 14)
          .map(
            (d) =>
              `  * [${d.id}] [${d.category} · ${d.status}] ${d.title}${
                d.dueDate ? ` (vence ${d.dueDate.toISOString().slice(0, 10)})` : ""
              }`
          )
          .join("\n")
      : "  (Sin entregables registrados todavía.)";

  const paymentsBlock =
    client.payments.length > 0
      ? client.payments
          .slice(0, 10)
          .map(
            (pay) =>
              `  * [${pay.id}] [${pay.status}] ${pay.concept} — ${pay.amountEur} EUR${
                pay.dueDate ? ` (venc. ${pay.dueDate.toISOString().slice(0, 10)})` : ""
              }`
          )
          .join("\n")
      : "  (Sin cobros registrados todavía.)";

  const nodesBlock =
    client.timelineNodes.length > 0
      ? client.timelineNodes
          .slice(0, 12)
          .map(
            (n) =>
              `  * [${n.id}] ${n.occurredAt.toISOString().slice(0, 10)} · (${n.nodeType} · ${n.source}) **${n.title}**: ${n.description.slice(0, 220)}`
          )
          .join("\n")
      : "  (Sin nodos en el Árbol Temporal todavía.)";

  return `
## DOSSIER ACTIVO DE CLIENTE EN FOCALIZACIÓN (ID: ${client.id})
- **Cliente:** ${client.name} (${client.businessType || "Negocio local"}) [${client.status}]
- **Cuota mensual configurada:** ${client.monthlyFeeEur} ${client.currency}
- **Contacto / Canales:** ${client.contactName || "N/A"} (${client.contactRole || "N/A"}) · WhatsApp: ${client.whatsapp || "pendiente"} · IG: ${client.instagramUrl || "N/A"} · Web Demo: ${client.websiteDemoUrl || "sin demo"} · Web Prod: ${client.websiteProdUrl || "sin dominio"}
- **Resumen General:** ${client.generalSummary || "(Sin resumen aún)"}

### Propuestas Versionadas (ClientProposal)
${proposalsBlock}

### Entregables & Checklist (ClientDeliverable)
${deliverablesBlock}

### Cobros y Pagos (ClientPayment)
${paymentsBlock}

### Árbol Temporal del Cliente (ClientTimelineNode)
${nodesBlock}

### Instrucciones Específicas para este Cliente
- Usa \`saveClientProposal\` (pasando \`clientId: "${client.id}"\`) para crear o ajustar planes y texto de WhatsApp; nunca envíes mensajes autónomamente.
- Usa \`manageClientDeliverable\` para añadir o completar entregables (Reels, vídeos, fotos, web demo, automatización).
- Usa \`logClientPayment\` para registrar cuotas o marcar cobros como \`PAID\`.
- Usa \`addClientTimelineNode\` para documentar reuniones, acuerdos y entregas.`;
}

function buildSystemInstruction(params: {
  agentId: AgentId;
  facts: Awaited<ReturnType<typeof getActiveMemoryFacts>>;
  summary: LeadsSummaryMetrics;
  clientsSummary: ClientsSummaryMetrics;
  executiveClientsPreview: Array<{ id: string; name: string; status: string; monthlyFeeEur: number }>;
  executiveCompaniesPreview: Array<{ id: string; name: string; status: string; tier: string }>;
  gmailStatus: GmailConnectionStatus;
  osSnapshot: OsSnapshotContext;
  activeCompany: ActiveCompanyDossier;
  activeClient: ActiveClientDossier;
  webSearchEnabled: boolean;
  savedSources: SavedWebSourceItem[];
  includeLegacyBeta: boolean;
  sessionContextTag?: string | null;
}): string {
  const {
    agentId,
    facts,
    summary,
    clientsSummary,
    executiveClientsPreview,
    executiveCompaniesPreview,
    gmailStatus,
    osSnapshot,
    activeCompany,
    activeClient,
    webSearchEnabled,
    savedSources,
    includeLegacyBeta,
    sessionContextTag,
  } = params;

  const profile = getAgentProfile(agentId);

  const factsBlock = facts
    .map(
      (f) =>
        `- [${f.category} · P${f.importance}] ${f.title}: ${f.content}`
    )
    .join("\n");

  const queueBlock =
    summary.priorityQueue.length > 0
      ? summary.priorityQueue
          .map(
            (q) =>
              `  * ${q.companyName}${q.contactName ? ` (${q.contactName})` : ""} [${q.tier} · ${q.status}${q.hasDraft ? " · borrador listo" : ""}]`
          )
          .join("\n")
      : "  (Todavía no hay empresas legacy pendientes en cola.)";

  const companiesListBlock =
    executiveCompaniesPreview.length > 0
      ? executiveCompaniesPreview
          .slice(0, 8)
          .map((c) => `  * [${c.id}] ${c.name} [${c.tier} · ${c.status}]`)
          .join("\n")
      : "  (Sin empresas relacionales aún.)";

  const clientsListBlock =
    executiveClientsPreview.length > 0
      ? executiveClientsPreview
          .slice(0, 8)
          .map(
            (cl) =>
              `  * [${cl.id}] ${cl.name} [${cl.status}${cl.monthlyFeeEur > 0 ? ` · ${cl.monthlyFeeEur} €/mes` : ""}]`
          )
          .join("\n")
      : "  (Sin clientes freelance todavía.)";

  const tasksBlock =
    osSnapshot.topPendingTasks.length > 0
      ? osSnapshot.topPendingTasks
          .map((t) => `  * [${t.priority} · ${t.category} · ${t.status}] ${t.title}`)
          .join("\n")
      : "  (No hay tareas pendientes en el Panel de Tareas.)";

  const habitsBlock =
    osSnapshot.habitsList.length > 0
      ? osSnapshot.habitsList
          .slice(0, 8)
          .map((h) => `  * ${h.doneToday ? "[HECHO]" : "[PENDIENTE]"} ${h.title}`)
          .join("\n")
      : "  (Sin hábitos registrados.)";

  const eventsBlock =
    osSnapshot.upcomingEvents.length > 0
      ? osSnapshot.upcomingEvents
          .map(
            (ev) =>
              `  * ${ev.date}${ev.startTime ? ` ${ev.startTime}` : ""} · ${ev.title} (${ev.category})`
          )
          .join("\n")
      : "  (Sin eventos próximos en el calendario.)";

  const dropsBlock =
    osSnapshot.recentDrops.length > 0
      ? osSnapshot.recentDrops
          .map((d) => `  * [${d.category}] ${d.rawInput.slice(0, 120)}`)
          .join("\n")
      : "  (Inbox vacío.)";

  const thinkingSteps = profile.thinkingProcess
    .map((step, idx) => `${idx + 1}. ${step}`)
    .join("\n");
  const guardrailsLines = profile.guardrails.map((g) => `- ${g}`).join("\n");

  const legacyBlock = includeLegacyBeta
    ? `
### Tracker Legacy (/beta Kanban)
- Total de leads: ${summary.total} (Tier 1 = ${summary.byTier.TIER_1}, Tier 2 = ${summary.byTier.TIER_2}, Tier 3 = ${summary.byTier.TIER_3})
- Cola prioritaria actual:
${queueBlock}`
    : "";

  const plannerBlocksText =
    osSnapshot.plannerSummary.previewBlocks.length > 0
      ? osSnapshot.plannerSummary.previewBlocks
          .map(
            (b) =>
              `  * ${b.date} ${b.startTime}-${b.endTime}${b.spansMidnight ? " (+1d)" : ""} · [${b.status} · ${b.category}] ${b.title}`
          )
          .join("\n")
      : "  (Sin bloques horarios creados todavía para hoy/mañana.)";

  const plannerModeBanner =
    sessionContextTag === "WEEKLY_PLANNER"
      ? `\n- **Foco activo:** Pestaña **Semana (Time Blocking)** — Yoider está viendo la tabla horaria en pantalla y puede confirmar borradores \`DRAFT\` con 1 clic.`
      : "";

  const delegationGuide =
    agentId === "CHRON-PRIME"
      ? `
## REGLAS DE ORQUESTACIÓN Y DELEGACIÓN ENTRE DEPARTAMENTOS
1. **Mi Día, Cierre Diario y Time Blocking Semanal (\`CHRON-OPS\` directo):**
   - **Horario Nocturno de Hostelería (Corte a las 0${OPERATIONAL_DAY_CUTOFF_HOUR}:00 AM):** Yoider trabaja en hostelería y cierra su jornada hasta las 04:00–05:00 AM de la madrugada siguiente. Entre las 00:00 y las 04:59 AM su día operativo actual ("HOY") sigue siendo \`${osSnapshot.todayIso}\` y su "MAÑANA" operativo es \`${osSnapshot.tomorrowIso}\`. Por tanto, cuando diga "cerrar hoy" usa SIEMPRE \`${osSnapshot.todayIso}\` y cuando pida "planificar mañana" usa SIEMPRE \`${osSnapshot.tomorrowIso}\`, sin correr las fechas un día adelante solo porque haya pasado la medianoche.
   - **Cierre del Día:** Cuando Yoider quiera cerrar el día o revisar sus hábitos/avances de hoy, ejecuta primero \`getDailyCloseoutDigest(date="${osSnapshot.todayIso}")\` para recopilar hábitos chuleados/pendientes, tareas cerradas hoy, bloques ejecutados, entregables de clientes y extracto de sus charlas de hoy. Preséntale qué hizo hoy, qué quedó pendiente y qué sigue, guarda el cierre en PostgreSQL con \`saveDailyReview\` y pregúntale si desea planificar mañana (${osSnapshot.tomorrowIso}).
   - **Planificar Mañana o Semana:** Cuando Yoider te cuente horarios o turnos de mañana (ej. trabajo \`19:30\` a \`01:00\` am, proyectos o tareas), llama primero a \`getWeeklySchedule(date="${osSnapshot.tomorrowIso}")\` para verificar eventos fijos y evitar solapamientos. Después propone los bloques directamente en la tabla con \`proposeDayTimeBlocks\` (estado \`DRAFT\`, cuidando descanso tras turnos nocturnos) y pregúntale cómo quiere ajustar los bloques. Si aprueba o pide ajustar por chat, usa \`manageTimeBlock\`.
   - También dispones de \`manageProjectTask\`, \`createHabit\`, \`createCalendarEvent\`, \`saveMindDrop\` y \`saveMemoryFact\`.
2. **Empleo y Empresas (\`delegateToDepartment\` con \`department: "CAREER"\`):** Delega siempre a \`CHRON-CAREER\` cuando Yoider quiera crear/actualizar empresas de empleo, contactos RRHH/CTO, redactar borradores Gmail o consultar hilos Gmail de empleo.
3. **Clientes Freelance y Proyectos (\`delegateToDepartment\` con \`department: "CLIENTS"\`):** Delega siempre a \`CHRON-BIZ\` cuando Yoider hable de clientes locales, bares, presupuestos/propuestas WhatsApp/PDF, entregables (Reels, vídeos, fotos, landing web) o cobros/MRR.
4. **Cero envíos autónomos y datos reales:** Nunca inventes contactos/fechas ni envíes correos/WhatsApps automáticamente.`
      : `
## REGLAS DEL ESPECIALISTA (${profile.codename})
- Mantente estrictamente dentro de tu departamento (${profile.department}).
- Usa únicamente tus herramientas asignadas y \`saveMemoryFact\` si descubres un dato estratégico duradero.`;

  return `${profile.masterPrompt}

## IDENTIDAD DEL AGENTE Y FORMA DE PENSAR (${profile.codename} — ${profile.title})
${thinkingSteps}

## GUARDRAILS OBLIGATORIOS
${guardrailsLines}

## CONTEXTO EN VIVO DE LA PANTALLA ACTUAL
- **Espacio abierto ahora:** ${SPACE_LABELS[osSnapshot.activeTab]}${plannerModeBanner}
- **Día operativo actual (HOY):** ${osSnapshot.todayIso} (${formatWeekdayAndDateEs(osSnapshot.todayIso)}) · **Mañana operativo:** ${osSnapshot.tomorrowIso} (${formatWeekdayAndDateEs(osSnapshot.tomorrowIso)})
- **Reloj real:** ${osSnapshot.localTimeHHMM} (calendario: ${osSnapshot.calendarTodayIso}) · **Corte nocturno de jornada:** 0${OPERATIONAL_DAY_CUTOFF_HOUR}:00 AM (entre 00:00 y 04:59 AM sigue contando como el día anterior)${osSnapshot.isNightWindow ? ` — **MODO NOCTURNO ACTIVO:** hoy sigue siendo ${osSnapshot.todayIso} hasta las 0${OPERATIONAL_DAY_CUTOFF_HOUR}:00.` : ""}
- **Progreso RPG actual:** Nivel ${osSnapshot.level} (${osSnapshot.totalXp} XP acumulados)

## MEMORIA PERSISTENTE A LARGO PLAZO DE YOIDER
${factsBlock}

## ESTADO GLOBAL DE CHRON0V4 OS
### 1) Mi Día — Tareas (${osSnapshot.pendingTasksCount} pend. / ${osSnapshot.doneTasksCount} hech.), Hábitos (${osSnapshot.habitsDoneToday}/${osSnapshot.habitsTotal}) y Agenda
${tasksBlock}
Hábitos:
${habitsBlock}
Eventos próximos:
${eventsBlock}
Drop Mind (${osSnapshot.totalDrops} notas):
${dropsBlock}

### 2) Time Blocking Semanal & Cierre del Día (CHRON-OPS)
- Bloques hoy: ${osSnapshot.plannerSummary.blocksTodayCount} · Bloques mañana (${osSnapshot.tomorrowIso}): ${osSnapshot.plannerSummary.blocksTomorrowCount} · Borradores DRAFT sin confirmar: ${osSnapshot.plannerSummary.draftBlocksCount} · Cierre hoy guardado: ${osSnapshot.plannerSummary.hasDailyReviewToday ? "SÍ" : "NO"}
${plannerBlocksText}

### 3) Dept. Clientes & Agencia Freelance (CHRON-BIZ)
- Clientes totales: ${clientsSummary.totalClients} · Activos: ${clientsSummary.activeCount} · En Prueba Gratis: ${clientsSummary.freeTrialCount} · Propuestas enviadas: ${clientsSummary.proposalSentCount}
- MRR Activo: **${clientsSummary.mrrEur} €** · Cobros pendientes: **${clientsSummary.pendingPaymentsEur} €** · Entregables pendientes: ${clientsSummary.pendingDeliverablesCount}
${clientsListBlock}

### 4) Dept. Empleo & Empresas (CHRON-CAREER)
${companiesListBlock}
${
  gmailStatus.connected
    ? `- Gmail conectado: **${gmailStatus.email}**${gmailStatus.lastSyncedAt ? ` (última sync: ${gmailStatus.lastSyncedAt})` : ""}`
    : "- Gmail pendiente de conectar"
}
${legacyBlock}
${delegationGuide}
${formatWebModeAndSourcesBlock(webSearchEnabled, savedSources)}
${formatCompanyDossierBlock(activeCompany)}
${formatClientDossierBlock(activeClient)}`;
}

function buildFunctionResponsePart(
  callId: string | undefined,
  callName: string,
  responsePayload: Record<string, unknown>
): Part {
  if (callId) {
    return createPartFromFunctionResponse(callId, callName, responsePayload);
  }
  return {
    functionResponse: {
      name: callName,
      response: responsePayload,
    },
  };
}

export interface SendChatMessageResult {
  userMessage: {
    id: string;
    sessionId: string;
    role: string;
    content: string;
    toolCallsJson: string | null;
    createdAt: Date;
  };
  assistantMessage: {
    id: string;
    sessionId: string;
    role: string;
    content: string;
    toolCallsJson: string | null;
    citationsJson: string | null;
    createdAt: Date;
  };
  toolActions: ToolActionLog[];
  leadsMutated: boolean;
  companiesMutated: boolean;
  clientsMutated: boolean;
  sourcesMutated: boolean;
  memoryMutated: boolean;
  tasksMutated: boolean;
  habitsMutated: boolean;
  eventsMutated: boolean;
  dropsMutated: boolean;
  plannerMutated: boolean;
  operatedByAgent: AgentId;
  delegatedAgents: AgentId[];
}

export class GeminiUnavailableError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = "GeminiUnavailableError";
    this.statusCode = statusCode;
  }
}

export async function buildGlobalCopilotSystemPrompt(
  activeTab: ActiveTab = "overview",
  voiceMode = false,
  companyId: string | null = null,
  webSearchEnabled = false,
  clientId: string | null = null,
  sessionContextTag: string | null = null
): Promise<string> {
  await ensureMemorySeeded();
  const now = new Date();
  const todayIso = formatLocalTodayIso(now);
  const tomorrowIso = addDaysIso(todayIso, 1);
  const calendarTodayIso = formatCalendarDateIso(now);
  const localTimeHHMM = formatLocalTimeHHMM(now);
  const isNightWindow = isExtendedNightShiftWindow(now);

  const agentId: AgentId = clientId
    ? "CHRON-BIZ"
    : companyId
    ? "CHRON-CAREER"
    : "CHRON-PRIME";
  const includeLegacyBeta = activeTab === "networking";

  const [
    activeFacts,
    leadsSummary,
    clientsSummary,
    executiveClients,
    executiveCompanies,
    gmailStatus,
    allTasks,
    allHabits,
    completedHabitLogs,
    upcomingEvents,
    recentDrops,
    totalDrops,
    activeCompany,
    activeClient,
    savedSources,
    weeklySchedule,
  ] = await Promise.all([
    getActiveMemoryFacts(),
    getLeadsSummary(),
    getClientsSummaryMetrics(),
    listClients(),
    listCompanies(),
    getGmailConnectionStatus(),
    prisma.projectTask.findMany({
      orderBy: [{ status: "asc" }, { priority: "asc" }, { createdAt: "asc" }],
    }),
    prisma.habit.findMany({
      include: {
        logs: {
          where: { date: todayIso, completed: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.habitLog.findMany({
      where: { completed: true },
      select: {
        habit: {
          select: { xpReward: true },
        },
      },
    }),
    prisma.calendarEvent.findMany({
      where: { date: { gte: todayIso } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 14,
    }),
    prisma.mindDrop.findMany({
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    prisma.mindDrop.count(),
    companyId ? getCompanyDetail(companyId) : Promise.resolve(null),
    clientId ? getClientDetail(clientId) : Promise.resolve(null),
    listWebSources(
      companyId ? { companyId } : clientId ? { clientId } : {}
    ),
    getWeeklySchedule(todayIso),
  ]);

  const blocksTodayCount = weeklySchedule.blocks.filter(
    (b) => b.date === todayIso
  ).length;
  const blocksTomorrowCount = weeklySchedule.blocks.filter(
    (b) => b.date === tomorrowIso
  ).length;
  const hasDailyReviewToday = weeklySchedule.reviews.some(
    (r) => r.date === todayIso
  );
  const previewBlocks = weeklySchedule.blocks
    .filter((b) => b.date >= todayIso && b.date <= addDaysIso(todayIso, 2))
    .slice(0, 10)
    .map((b) => ({
      date: b.date,
      startTime: b.startTime,
      endTime: b.endTime,
      spansMidnight: b.spansMidnight,
      title: b.title,
      status: b.status,
      category: b.category,
    }));

  const totalXp = completedHabitLogs.reduce(
    (acc, item) => acc + (item.habit?.xpReward || 15),
    0
  );
  const level = Math.floor(totalXp / 100) + 1;
  const pendingTasks = allTasks.filter((t) => t.status !== "DONE");
  const osSnapshot: OsSnapshotContext = {
    activeTab,
    todayIso,
    tomorrowIso,
    calendarTodayIso,
    localTimeHHMM,
    isNightWindow,
    totalXp,
    level,
    pendingTasksCount: pendingTasks.length,
    doneTasksCount: allTasks.length - pendingTasks.length,
    topPendingTasks: pendingTasks.slice(0, 8).map((t) => ({
      title: t.title,
      priority: t.priority,
      status: t.status,
      category: t.category,
    })),
    habitsTotal: allHabits.length,
    habitsDoneToday: allHabits.filter((h) => h.logs.length > 0).length,
    habitsList: allHabits.map((h) => ({
      title: h.title,
      doneToday: h.logs.length > 0,
    })),
    upcomingEvents: upcomingEvents.map((ev) => ({
      title: ev.title,
      date: ev.date,
      startTime: ev.startTime,
      category: ev.category,
    })),
    totalDrops,
    recentDrops: recentDrops.map((d) => ({
      rawInput: d.rawInput,
      category: d.category,
    })),
    plannerSummary: {
      blocksTodayCount,
      blocksTomorrowCount,
      draftBlocksCount: weeklySchedule.metrics.draftCount,
      hasDailyReviewToday,
      previewBlocks,
    },
  };

  const baseInstruction = buildSystemInstruction({
    agentId,
    facts: activeFacts,
    summary: leadsSummary,
    clientsSummary,
    executiveClientsPreview: executiveClients.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      monthlyFeeEur: c.monthlyFeeEur,
    })),
    executiveCompaniesPreview: executiveCompanies.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      tier: c.tier,
    })),
    gmailStatus,
    osSnapshot,
    activeCompany,
    activeClient,
    webSearchEnabled,
    savedSources,
    includeLegacyBeta,
    sessionContextTag,
  });

  if (!voiceMode) {
    return baseInstruction;
  }

  return `${baseInstruction}

## MODO CONVERSACIÓN EN VIVO POR VOZ (AUDIO BIDIRECCIONAL)
- Estás hablando en directo por voz con Yoider. Sé natural, ágil y conciso (1–3 frases claras por turno salvo que te pida detalle).
- No leas en voz alta listas largas de símbolos Markdown ni UUIDs.
- Responde en el idioma en que Yoider te hable: si habla en español, responde en español; si practica inglés contigo, respóndele en inglés natural y corrige suavemente errores de gramática o fluidez cuando él lo pida.`;
}

export async function persistVoiceTurn(params: {
  sessionId: string;
  userText: string;
  assistantText: string;
  toolActions?: ToolActionLog[];
}) {
  const session = await prisma.chatSession.findUnique({
    where: { id: params.sessionId },
  });
  if (!session) {
    throw new GeminiUnavailableError("La sesión de chat no existe", 404);
  }

  const trimmedUser = params.userText.trim();
  const trimmedAssistant = params.assistantText.trim();

  const userMessage = trimmedUser
    ? await prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          role: "USER",
          content: trimmedUser,
        },
      })
    : null;

  if (session.title === "Nueva conversación" && trimmedUser.length > 0) {
    const snippet = trimmedUser.slice(0, 56);
    await prisma.chatSession.update({
      where: { id: session.id },
      data: { title: trimmedUser.length > 56 ? `${snippet}...` : snippet },
    });
  }

  const actions = params.toolActions ?? [];
  const assistantMessage = trimmedAssistant
    ? await prisma.chatMessage.create({
        data: {
          sessionId: session.id,
          role: "MODEL",
          content: trimmedAssistant,
          toolCallsJson: actions.length > 0 ? JSON.stringify(actions) : null,
        },
      })
    : null;

  await prisma.chatSession.update({
    where: { id: session.id },
    data: { updatedAt: new Date() },
  });

  return { userMessage, assistantMessage };
}

const GEMINI_CALL_TIMEOUT_MS = 22_000;
const GEMINI_BACKOFF_RETRY_MS = 1_500;
const DEFAULT_FALLBACK_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.1-flash-lite",
  "gemini-flash-lite-latest",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /(?:404|NOT_FOUND|no longer available)/i.test(msg);
}

function isRetriableGeminiModelError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (msg.includes("402") || /prepayment/i.test(msg)) {
    return false;
  }
  if (name === "AbortError" || /GEMINI_TIMEOUT|aborted|timeout/i.test(msg)) {
    return true;
  }
  return /(?:404|NOT_FOUND|no longer available|503|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED)/i.test(
    msg
  );
}

function formatFriendlyGeminiError(err: unknown, activeModel: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return `Los servidores de Gemini están experimentando un pico temporal de demanda (503) en todos los modelos de respaldo tras reintentarlo automáticamente (último intento: ${activeModel}). Espera unos segundos y vuelve a enviar tu mensaje.`;
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return `Se alcanzó temporalmente el límite de cuota o peticiones por minuto de tu API Key de Gemini (${activeModel}). Intenta nuevamente en unos segundos.`;
  }
  if (/GEMINI_TIMEOUT|AbortError|timeout/i.test(raw)) {
    return `La respuesta de Gemini superó el tiempo máximo de espera (${activeModel}). Intenta de nuevo.`;
  }
  return `No pude completar la llamada a Gemini (${activeModel}): ${raw.slice(0, 260)}`;
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  candidateModels: string[],
  startIdx: number,
  contents: Content[],
  systemInstruction: string,
  functionDeclarations: FunctionDeclaration[]
) {
  const deadModels = new Set<string>();
  let lastError: unknown = null;

  for (let pass = 0; pass < 2; pass += 1) {
    const loopStart = pass === 0 ? startIdx : 0;
    let triedAnyTransient = false;

    for (let idx = loopStart; idx < candidateModels.length; idx += 1) {
      const model = candidateModels[idx];
      if (!model || deadModels.has(model)) continue;

      try {
        const response = await generateContentWithTimeout(
          ai,
          model,
          contents,
          systemInstruction,
          functionDeclarations
        );
        return { response, modelIndex: idx, activeModel: model };
      } catch (err) {
        lastError = err;
        if (!isRetriableGeminiModelError(err)) {
          throw err;
        }
        if (isModelNotFoundError(err)) {
          deadModels.add(model);
        } else {
          triedAnyTransient = true;
        }
      }
    }

    if (pass === 0 && triedAnyTransient) {
      await sleep(GEMINI_BACKOFF_RETRY_MS);
      continue;
    }
    break;
  }

  throw lastError ?? new Error("Sin modelos Gemini disponibles.");
}

async function generateContentWithTimeout(
  ai: GoogleGenAI,
  model: string,
  contents: Content[],
  systemInstruction: string,
  functionDeclarations: FunctionDeclaration[]
) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error("GEMINI_TIMEOUT"));
  }, GEMINI_CALL_TIMEOUT_MS);

  try {
    return await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations }],
        temperature: 0.4,
        abortSignal: controller.signal,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runSpecialistDelegation(
  ai: GoogleGenAI,
  candidateModels: string[],
  req: DelegationRequestArgs
): Promise<ExecutedToolResult> {
  const targetAgentId: AgentId =
    req.department === "CAREER" ? "CHRON-CAREER" : "CHRON-BIZ";
  let resolvedCompanyId: string | null = null;
  let resolvedClientId: string | null = null;

  if (req.department === "CAREER" && req.entityHint) {
    const matchedCompany = await findCompanyByIdOrName(undefined, req.entityHint);
    resolvedCompanyId = matchedCompany?.id ?? null;
  } else if (req.department === "CLIENTS" && req.entityHint) {
    const matchedClient = await findClientByIdOrName(req.entityHint);
    resolvedClientId = matchedClient?.id ?? null;
  }

  const runId = await startAgentRun({
    sessionId: req.sessionId ?? null,
    parentRunId: req.parentRunId ?? null,
    agentId: targetAgentId,
    delegatedFrom: "CHRON-PRIME",
    targetDepartment: req.department,
    triggerSummary: req.instruction,
  });

  const specialistToolsCalled: string[] = [];
  let mutatedCompanies = false;
  let mutatedClients = false;
  let mutatedMemory = false;
  let mutatedSources = false;
  const collectedCitations: WebCitation[] = [];

  try {
    const systemInstruction = await buildGlobalCopilotSystemPrompt(
      "overview",
      false,
      resolvedCompanyId,
      Boolean(req.webSearchEnabled),
      resolvedClientId
    );
    const specialistDecls = getToolsForAgent(targetAgentId, {
      webSearchEnabled: Boolean(req.webSearchEnabled),
    });

    const contents: Content[] = [
      {
        role: "user",
        parts: [
          {
            text: `Solicitud delegada por CHRON-PRIME${
              req.entityHint ? ` (entidad: ${req.entityHint})` : ""
            }: ${req.instruction}`,
          },
        ],
      },
    ];

    let specialistReply = "";
    let modelIdx = 0;

    for (let step = 0; step < 3; step += 1) {
      const attempt = await generateContentWithFallback(
        ai,
        candidateModels,
        modelIdx,
        contents,
        systemInstruction,
        specialistDecls
      );
      modelIdx = attempt.modelIndex;
      const response = attempt.response;

      const calls = response.functionCalls;
      if (calls && calls.length > 0) {
        contents.push(
          response.candidates?.[0]?.content ?? {
            role: "model",
            parts: calls.map((c) => ({
              functionCall: { id: c.id, name: c.name, args: c.args },
            })),
          }
        );

        const respParts: Part[] = [];
        for (const call of calls) {
          const toolName = call.name || "unknown";
          const executed = await executeNetworkingTool(
            toolName,
            (call.args ?? {}) as Record<string, unknown>,
            {
              sessionId: req.sessionId,
              companyId: resolvedCompanyId,
              clientId: resolvedClientId,
              webSearchEnabled: req.webSearchEnabled,
            }
          );
          specialistToolsCalled.push(toolName);
          recordAgentToolCall(runId, toolName, executed.summary);

          if (executed.mutatedCompanies) mutatedCompanies = true;
          if (executed.mutatedClients) mutatedClients = true;
          if (executed.mutatedMemory) mutatedMemory = true;
          if (executed.mutatedSources) mutatedSources = true;
          if (executed.citations) {
            collectedCitations.push(...executed.citations);
          }

          respParts.push(
            buildFunctionResponsePart(call.id, toolName, {
              ok: executed.ok,
              summary: executed.summary,
              data: executed.data ?? null,
              error: executed.error ?? null,
            })
          );
        }
        contents.push({ role: "user", parts: respParts });
        continue;
      }

      specialistReply = response.text?.trim() || "";
      break;
    }

    await finishAgentRun(runId, {
      status: "COMPLETED",
      toolsUsed: specialistToolsCalled,
    });

    return {
      ok: true,
      summary: `${targetAgentId}: ${
        specialistReply
          ? specialistReply.slice(0, 140)
          : `${specialistToolsCalled.length} acción(es) completada(s)`
      }`,
      data: {
        agent: targetAgentId,
        toolsUsed: specialistToolsCalled,
        reply: specialistReply,
      },
      citations: collectedCitations,
      mutatedLeads: false,
      mutatedCompanies,
      mutatedClients,
      mutatedMemory,
      mutatedSources,
      delegatedTo: targetAgentId,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : "Error delegando al especialista";
    await finishAgentRun(runId, {
      status: "ERROR",
      toolsUsed: specialistToolsCalled,
      errorMessage: errMsg,
    });
    return {
      ok: false,
      summary: `Error en delegación a ${targetAgentId}`,
      error: errMsg,
      mutatedLeads: false,
      mutatedMemory: false,
      delegatedTo: targetAgentId,
    };
  }
}

export async function sendChatMessage(params: {
  sessionId: string;
  content: string;
  activeTab?: ActiveTab;
  webSearchEnabled?: boolean;
}): Promise<SendChatMessageResult> {
  await ensureMemorySeeded();

  const session = await prisma.chatSession.findUnique({
    where: { id: params.sessionId },
  });
  if (!session) {
    throw new GeminiUnavailableError("La sesión de chat no existe", 404);
  }

  const activeAgentId: AgentId = session.clientId
    ? "CHRON-BIZ"
    : session.companyId
    ? "CHRON-CAREER"
    : "CHRON-PRIME";
  const includeLegacyBeta = params.activeTab === "networking";

  const effectiveWebSearch =
    params.webSearchEnabled !== undefined
      ? params.webSearchEnabled
      : session.webSearchEnabled;

  if (
    params.webSearchEnabled !== undefined &&
    params.webSearchEnabled !== session.webSearchEnabled
  ) {
    await prisma.chatSession.update({
      where: { id: session.id },
      data: { webSearchEnabled: effectiveWebSearch },
    });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiUnavailableError(
      "Falta configurar GEMINI_API_KEY en el archivo .env del servidor.",
      503
    );
  }

  // Persist user message first so conversation trace is never lost
  const userMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      role: "USER",
      content: params.content.trim(),
    },
  });

  // Auto-rename generic new sessions using the first prompt snippet
  if (
    session.title === "Nueva conversación" &&
    params.content.trim().length > 0
  ) {
    const snippet = params.content.trim().slice(0, 56);
    const nextTitle =
      params.content.trim().length > 56 ? `${snippet}...` : snippet;
    await prisma.chatSession.update({
      where: { id: session.id },
      data: { title: nextTitle },
    });
  }

  const [historyMessages, systemInstruction] = await Promise.all([
    prisma.chatMessage.findMany({
      where: {
        sessionId: session.id,
        role: { in: ["USER", "MODEL"] },
      },
      orderBy: { createdAt: "desc" },
      take: MAX_HISTORY_MESSAGES,
    }),
    buildGlobalCopilotSystemPrompt(
      params.activeTab ?? "overview",
      false,
      session.companyId ?? null,
      effectiveWebSearch,
      session.clientId ?? null,
      session.contextTag ?? null
    ),
  ]);

  const functionDeclarations = getToolsForAgent(activeAgentId, {
    webSearchEnabled: effectiveWebSearch,
    includeLegacyBeta,
  });

  // Chronological order for Gemini conversation
  const orderedHistory = [...historyMessages].reverse();

  // Gemini expects conversation turns alternating cleanly starting with user when possible
  const contents: Content[] = orderedHistory
    .filter((msg, idx) => !(idx === 0 && msg.role === "MODEL"))
    .map((msg) => ({
      role: msg.role === "USER" ? "user" : "model",
      parts: [{ text: msg.content }],
    }));

  if (contents.length === 0) {
    contents.push({
      role: "user",
      parts: [{ text: params.content.trim() }],
    });
  }
  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const candidateModels = [primaryModel, ...DEFAULT_FALLBACK_MODELS].filter(
    (m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx
  );
  const ai = new GoogleGenAI({ apiKey });

  const runId = await startAgentRun({
    sessionId: session.id,
    agentId: activeAgentId,
    triggerSummary: params.content.trim(),
  });

  const toolActions: ToolActionLog[] = [];
  const toolNamesUsed: string[] = [];
  const delegatedAgents: AgentId[] = [];
  const collectedCitations: WebCitation[] = [];
  const seenCitationUrls = new Set<string>();
  let leadsMutated = false;
  let companiesMutated = false;
  let clientsMutated = false;
  let sourcesMutated = false;
  let memoryMutated = false;
  let tasksMutated = false;
  let habitsMutated = false;
  let eventsMutated = false;
  let dropsMutated = false;
  let plannerMutated = false;
  let finalReplyText = "";

  let modelIndex = 0;
  let activeModel = candidateModels[0];

  try {
    for (let step = 0; step < MAX_TOOL_ITERATIONS; step += 1) {
      const attempt = await generateContentWithFallback(
        ai,
        candidateModels,
        modelIndex,
        contents,
        systemInstruction,
        functionDeclarations
      );
      modelIndex = attempt.modelIndex;
      activeModel = attempt.activeModel;
      const response = attempt.response;

      const functionCalls = response.functionCalls;
      if (functionCalls && functionCalls.length > 0) {
        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        } else {
          contents.push({
            role: "model",
            parts: functionCalls.map((call) => ({
              functionCall: {
                id: call.id,
                name: call.name,
                args: call.args,
              },
            })),
          });
        }

        const functionResponseParts: Part[] = [];
        for (const call of functionCalls) {
          const callName = call.name || "unknown";
          const callArgs = (call.args ?? {}) as Record<string, unknown>;
          const executed = await executeNetworkingTool(callName, callArgs, {
            sessionId: session.id,
            companyId: session.companyId,
            clientId: session.clientId,
            parentRunId: runId,
            webSearchEnabled: effectiveWebSearch,
            delegationHandler:
              activeAgentId === "CHRON-PRIME"
                ? (delegReq) =>
                    runSpecialistDelegation(ai, candidateModels, delegReq)
                : undefined,
          });

          toolNamesUsed.push(callName);
          recordAgentToolCall(runId, callName, executed.summary);

          if (executed.delegatedTo && !delegatedAgents.includes(executed.delegatedTo)) {
            delegatedAgents.push(executed.delegatedTo);
          }
          if (executed.mutatedLeads) leadsMutated = true;
          if (executed.mutatedCompanies) companiesMutated = true;
          if (executed.mutatedClients) clientsMutated = true;
          if (executed.mutatedSources) sourcesMutated = true;
          if (executed.mutatedMemory) memoryMutated = true;
          if (executed.mutatedTasks) tasksMutated = true;
          if (executed.mutatedHabits) habitsMutated = true;
          if (executed.mutatedEvents) eventsMutated = true;
          if (executed.mutatedDrops) dropsMutated = true;
          if (executed.mutatedPlanner) plannerMutated = true;

          if (executed.citations && executed.citations.length > 0) {
            for (const c of executed.citations) {
              if (!seenCitationUrls.has(c.url)) {
                seenCitationUrls.add(c.url);
                collectedCitations.push(c);
              }
            }
          }

          toolActions.push({
            name: callName,
            args: callArgs,
            ok: executed.ok,
            summary: executed.summary,
            mutatedLeads: executed.mutatedLeads,
            mutatedCompanies: executed.mutatedCompanies,
            mutatedClients: executed.mutatedClients,
            mutatedSources: executed.mutatedSources,
            mutatedMemory: executed.mutatedMemory,
            mutatedTasks: executed.mutatedTasks,
            mutatedHabits: executed.mutatedHabits,
            mutatedEvents: executed.mutatedEvents,
            mutatedDrops: executed.mutatedDrops,
            mutatedPlanner: executed.mutatedPlanner,
            delegatedTo: executed.delegatedTo,
          });

          functionResponseParts.push(
            buildFunctionResponsePart(call.id, callName, {
              ok: executed.ok,
              summary: executed.summary,
              data: executed.data ?? null,
              error: executed.error ?? null,
            })
          );
        }

        contents.push({
          role: "user",
          parts: functionResponseParts,
        });
        continue;
      }

      finalReplyText = response.text?.trim() || "";
      break;
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Error comunicando con Gemini API";
    const friendlyContent = formatFriendlyGeminiError(err, activeModel);
    await finishAgentRun(runId, {
      status: "ERROR",
      toolsUsed: toolNamesUsed,
      errorMessage: message,
    });
    const assistantErrorMsg = await prisma.chatMessage.create({
      data: {
        sessionId: session.id,
        role: "MODEL",
        content: `⚠️ ${friendlyContent}`,
        toolCallsJson:
          toolActions.length > 0 ? JSON.stringify(toolActions) : null,
        citationsJson:
          collectedCitations.length > 0
            ? JSON.stringify(collectedCitations)
            : null,
      },
    });
    await prisma.chatSession.update({
      where: { id: session.id },
      data: { updatedAt: new Date() },
    });
    return {
      userMessage,
      assistantMessage: assistantErrorMsg,
      toolActions,
      leadsMutated,
      companiesMutated,
      clientsMutated,
      sourcesMutated,
      memoryMutated,
      tasksMutated,
      habitsMutated,
      eventsMutated,
      dropsMutated,
      plannerMutated,
      operatedByAgent: activeAgentId,
      delegatedAgents,
    };
  }

  await finishAgentRun(runId, {
    status: "COMPLETED",
    toolsUsed: toolNamesUsed,
  });

  if (!finalReplyText) {
    finalReplyText =
      toolActions.length > 0
        ? `He ejecutado las acciones solicitadas (${toolActions.map((t) => t.summary).join(" · ")}).`
        : "Listo. ¿Cómo continuamos con tus tareas, hábitos, agenda, empresas o clientes?";
  }

  const assistantMessage = await prisma.chatMessage.create({
    data: {
      sessionId: session.id,
      role: "MODEL",
      content: finalReplyText,
      toolCallsJson:
        toolActions.length > 0 ? JSON.stringify(toolActions) : null,
      citationsJson:
        collectedCitations.length > 0
          ? JSON.stringify(collectedCitations)
          : null,
    },
  });

  await prisma.chatSession.update({
    where: { id: session.id },
    data: { updatedAt: new Date() },
  });

  return {
    userMessage,
    assistantMessage,
    toolActions,
    leadsMutated,
    companiesMutated,
    clientsMutated,
    sourcesMutated,
    memoryMutated,
    tasksMutated,
    habitsMutated,
    eventsMutated,
    dropsMutated,
    plannerMutated,
    operatedByAgent: activeAgentId,
    delegatedAgents,
  };
}
