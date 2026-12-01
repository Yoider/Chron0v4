# Plan de Ejecución v2 — Pestaña `Clientes` y Arquitectura Multi-Agente por Departamentos en Chron_0V4

> **Estado:** Plan v2 documentado tras auditar las 18 herramientas actuales en `src/lib/ai/geminiTools.ts` y `src/lib/ai/chatService.ts`. No se ha modificado código todavía.

---

## 1. Objetivo, Alcance y Principios de Seguridad

1. Añadir una tercera pestaña principal **`Clientes`** en la *toolbar* lateral de **Chron_0V4** (`Copiloto` | `Empresas` | `Clientes`), completamente separada del módulo de búsqueda de empleo (`Empresas` y `/beta`), precargando **"La Casa de los Abuelos Alipapa"** (`@lcdla_alipaperia`).
2. Reorganizar la capa de IA desde un único bot monolítico (18 herramientas mezcladas que llegarían a 24) hacia una arquitectura **Orquestador + Departamentos Especialistas** (`CHRON-PRIME`, `CHRON-CAREER`, `CHRON-BIZ`, `CHRON-OPS`, `CHRON-INTEL`).
3. Añadir en **cada pestaña / departamento de la UI** un badge clicable con el bot que opera esa vista, abriendo una **Ficha del Agente** (*Modal Cyber-Notion*) donde podrás inspeccionar en vivo su **Prompt Maestro**, **Forma de Pensar**, **Herramientas Activas** y **Reglas de Seguridad** (servidos desde una única fuente de verdad compartida con el motor real de Gemini).
4. Incluir un **Panel interactivo de Topología en Vivo (`Topología IA`)**, accesible desde la barra lateral (junto a `Esquema DB 3D`) y desde cualquier badge de agente, donde visualizarás en tiempo real la jerarquía **Yoider -> Orquestador (`CHRON-PRIME`) -> Departamentos (`CHRON-CAREER`, `CHRON-BIZ`, `CHRON-OPS`, `CHRON-INTEL`) -> PostgreSQL**, viendo iluminarse nodos y conexiones mientras ejecutan, inspeccionando trazas persistentes y probando prompts en vivo desde el propio panel.

- **Separación limpia frente a `Empresas` y `/beta`:** `Client`, `ClientProposal`, `ClientDeliverable`, `ClientPayment` y `ClientTimelineNode` viven aparte de `Company` (`Empresas`) y `CompanyLead` (`/beta`). Las 4 tools *legacy* (`upsertCompanyLead`, `updateLeadStatus`, `listLeadsSummary`, `syncGmailFollowUps`) quedarán aisladas exclusivamente para `/beta`.
- **Cero envíos autónomos:** Ningún bot envía emails ni mensajes de WhatsApp por su cuenta; guardan borradores/propuestas en PostgreSQL para revisión y envío manual.
- **Sin contraseñas en claro:** El bloque **Contactos, Redes & Accesos** advierte no guardar contraseñas en texto plano; `accessNotes` se oculta en `Esquema DB 3D`.

---

## 2. Auditoría de Herramientas Actuales y División en Departamentos

### Inventario Completo Verificado (18 actuales + 5 nuevas de Clientes + 1 Orquestador = 24)

| Departamento / Ámbito | Herramienta actual o nueva | Estado | Bot responsable | Función exacta |
| :--- | :--- | :--- | :--- | :--- |
| **Mi Día & Operación Diaria** | `manageProjectTask` | Existente | `CHRON-OPS` / `CHRON-PRIME` | Crea, actualiza estado (`TODO`, `IN_PROGRESS`, `DONE`) o prioriza tareas en `ProjectTask`. |
| **Mi Día & Operación Diaria** | `createHabit` | Existente | `CHRON-OPS` / `CHRON-PRIME` | Crea hábitos diarios con XP en `Habit`. |
| **Mi Día & Operación Diaria** | `createCalendarEvent` | Existente | `CHRON-OPS` / `CHRON-PRIME` | Agenda eventos, grabaciones, entrevistas o recordatorios en `CalendarEvent`. |
| **Mi Día & Operación Diaria** | `saveMindDrop` | Existente | `CHRON-OPS` / `CHRON-PRIME` | Guarda ideas rápidas estructuradas en `MindDrop`. |
| **Memoria Transversal** | `saveMemoryFact` | Existente | Todos (`PRIME` / `CAREER` / `BIZ`) | Persiste hechos duraderos del perfil, estrategia y objetivos en `MemoryFact`. |
| **Dept. Empleo (`Empresas`)** | `upsertCompanyProfile` | Existente | `CHRON-CAREER` | Crea/actualiza ficha relacional en `Company` (empleo). |
| **Dept. Empleo (`Empresas`)** | `upsertCompanyContact` | Existente | `CHRON-CAREER` | Añade/actualiza RRHH, CTO o contactos en `CompanyContact`. |
| **Dept. Empleo (`Empresas`)** | `saveCompanyEmailDraft` | Existente | `CHRON-CAREER` | Guarda borrador `DRAFT` en `CompanyEmail` (nunca envía). |
| **Dept. Empleo (`Empresas`)** | `addCompanyContextNode` | Existente | `CHRON-CAREER` | Registra hitos/ramas en `CompanyContextNode`. |
| **Dept. Empleo (`Empresas`)** | `syncCompanyGmailHistory` | Existente | `CHRON-CAREER` | Lectura/sincronización de hilos Gmail y detección de respuestas. |
| **Legacy `/beta` (Aislado)** | `upsertCompanyLead` | Existente (Legacy) | Solo `/beta` | Mantiene compatibilidad con la tabla plana `CompanyLead` en `/beta`. |
| **Legacy `/beta` (Aislado)** | `updateLeadStatus` | Existente (Legacy) | Solo `/beta` | Actualiza estado Kanban de `CompanyLead` en `/beta`. |
| **Legacy `/beta` (Aislado)** | `listLeadsSummary` | Existente (Legacy) | Solo `/beta` | Lista resumen de `CompanyLead` en `/beta`. |
| **Legacy `/beta` (Aislado)** | `syncGmailFollowUps` | Existente (Legacy) | Solo `/beta` | Sincroniza Gmail sobre `CompanyLead` en `/beta`. |
| **Dept. Investigación Web** | `searchWeb` | Existente (`Web ON`) | `CHRON-INTEL` (y especialistas si `Web ON`) | Búsqueda en tiempo real con citas verificables (Tavily / Gemini / DDG / Wiki). |
| **Dept. Investigación Web** | `saveWebSource` | Existente | `CHRON-INTEL` / `PRIME` / `CAREER` / `BIZ` | Guarda URL, resumen y etiquetas en `WebSource` (vinculable a empresa o cliente). |
| **Dept. Investigación Web** | `linkWebSources` | Existente | `CHRON-INTEL` / `PRIME` / `CAREER` / `BIZ` | Crea relaciones semánticas en `WebSourceRelation`. |
| **Dept. Investigación Web** | `searchSavedSources` | Existente | Todos | Busca fuentes web ya guardadas en PostgreSQL sin depender de Internet. |
| **Dept. Clientes (`Clientes`)** | `upsertClient` | **NUEVA** | `CHRON-BIZ` | Crea/actualiza cliente freelance/agencia, estado pipeline, canales y MRR en `Client`. |
| **Dept. Clientes (`Clientes`)** | `saveClientProposal` | **NUEVA** | `CHRON-BIZ` | Crea/edita propuesta multi-plan (`plansJson`), semana gratis y mensaje WhatsApp en `ClientProposal`. |
| **Dept. Clientes (`Clientes`)** | `manageClientDeliverable` | **NUEVA** | `CHRON-BIZ` | Crea o actualiza entregables (Reels, vídeos, fotos, web demo, automatización) en `ClientDeliverable`. |
| **Dept. Clientes (`Clientes`)** | `logClientPayment` | **NUEVA** | `CHRON-BIZ` | Registra cobros mensuales/únicos o los marca pagados en `ClientPayment`. |
| **Dept. Clientes (`Clientes`)** | `addClientTimelineNode` | **NUEVA** | `CHRON-BIZ` | Añade hitos o ramas al Árbol Temporal en `ClientTimelineNode`. |
| **Orquestación** | `delegateToDepartment` | **NUEVA** | `CHRON-PRIME` | Delega bajo demanda a `CHRON-CAREER` o `CHRON-BIZ` con contexto aislado. |

### Topología Orquestador + Departamentos (Hub & Spoke ligero)

```mermaid
flowchart TD
    User["Yoider Murillo"] --> TabChat["Pestaña Copiloto -> CHRON-PRIME (Orquestador)"]
    User --> TabEmp["Pestaña Empresas -> CHRON-CAREER (Empleo)"]
    User --> TabCli["Pestaña Clientes -> CHRON-BIZ (Agencia/Freelance)"]
    User --> RailDay["Panel Mi Día -> CHRON-OPS (Operación Diaria)"]
    User --> DrawerWeb["Drawer Fuentes Web -> CHRON-INTEL (Investigación)"]
    User -. "Solo lectura 3D" .-> Tab3D["Esquema DB 3D (Mapa PostgreSQL)"]

    TabChat -- "Acción directa baja latencia" --> RailDay
    TabChat -- "delegateToDepartment(CAREER)" --> TabEmp
    TabChat -- "delegateToDepartment(CLIENTS)" --> TabCli
    TabChat -. "Si Web ON / Fuentes" .-> DrawerWeb
    TabEmp -. "Si Web ON / Fuentes" .-> DrawerWeb
    TabCli -. "Si Web ON / Fuentes" .-> DrawerWeb

    TabEmp --> DB[("PostgreSQL + MemoryFact Compartida")]
    TabCli --> DB
    RailDay --> DB
    DrawerWeb --> DB
```

### Mapa Vista / Pestaña -> Bot Operador, Forma de Pensar y Prompt Maestro

Cada perfil vivirá en `src/lib/ai/agentRegistry.ts` como única fuente de verdad compartida entre Gemini y el modal **Ficha del Agente** en la UI.

#### 1. `CHRON-PRIME` — Orquestador Global & Coach Estratégico
- **Opera:** Pestaña **`Copiloto`** (Chat Principal + Voz Live).
- **Forma de Pensar:** (1) Evalúa energía/hora actual para proponer bloques realistas; (2) Enruta tareas diarias a acciones directas de `CHRON-OPS`, empleo a `delegateToDepartment("CAREER")` y clientes a `delegateToDepartment("CLIENTS")`; (3) Persiste hechos relevantes con `saveMemoryFact`; (4) Consolida un resumen claro indicando qué departamento intervino.
- **Prompt Maestro:** *Eres `CHRON-PRIME`, el Orquestador Ejecutivo y Coach Diario de Yoider Murillo Salazar (Yoi) dentro de Chron_0V4 OS. Tienes visibilidad ejecutiva de su día (`Mi Día`: hábitos, tareas, calendario), sus objetivos de carrera (`Empresas`) y sus clientes freelance/agencia (`Clientes`). Tu forma de pensar prioriza el realismo y la energía disponible: ante bloqueos o días pesados, reduces la fricción a 1–3 pasos concretos. Cuando la petición requiera gestionar una empresa de empleo (`Empresas`) o un cliente/propuesta comercial (`Clientes`), delega mediante `delegateToDepartment` al especialista correspondiente (`CAREER` o `CLIENTS`). Nunca envías correos ni WhatsApp autónomamente.*
- **Herramientas:** `manageProjectTask`, `createHabit`, `createCalendarEvent`, `saveMindDrop`, `saveMemoryFact`, `delegateToDepartment`, `saveWebSource`, `linkWebSources`, `searchSavedSources`, + `searchWeb` (`Web ON`).

#### 2. `CHRON-CAREER` — Agente Dept. Empleo & Empresas
- **Opera:** Pestaña **`Empresas & Emailing`** (`CompanyCopilotPanel`).
- **Forma de Pensar:** (1) Analiza contactos, respuestas Gmail y Árbol Temporal; (2) Alinea el perfil Full Stack (.NET Core / Next.js / Vue / PostgreSQL / IA) con `https://cvyoi.n0v4.es`; (3) Prepara borradores `DRAFT` y actualiza nodos cronológicos sin enviar jamás correos automáticamente.
- **Prompt Maestro:** *Eres `CHRON-CAREER`, el Estratega de Carrera Técnica y Búsqueda de Empleo de Yoider en Chron_0V4. Posicionas su perfil Full Stack (.NET Core/C#, Next.js/TypeScript, Vue.js, SQL/PostgreSQL, Gemini AI) ante RRHH, CTOs y tech leads. Piensas de forma analítica y orientada a entrevista: personalizas cada correo según stack y Árbol Temporal, incluyes `https://cvyoi.n0v4.es` y mantienes limpia la ficha (`Company`, `CompanyContact`, `CompanyContextNode`). Política inviolable: solo creas borradores `DRAFT` (`saveCompanyEmailDraft`); jamás envías correos sin confirmación manual en UI.*
- **Herramientas:** `upsertCompanyProfile`, `upsertCompanyContact`, `saveCompanyEmailDraft`, `addCompanyContextNode`, `syncCompanyGmailHistory`, `saveMemoryFact`, `saveWebSource`, `linkWebSources`, `searchSavedSources`, + `searchWeb` (`Web ON`).

#### 3. `CHRON-BIZ` — Agente Dept. Clientes & Agencia Freelance
- **Opera:** Pestaña **`Clientes & Proyectos`** (`ClientCopilotPanel`).
- **Forma de Pensar:** (1) Protege tiempo y coste de Yoider en pruebas gratis (landing demo `0 EUR` antes de comprar dominio, sesión única acotada); (2) Diseña propuestas escalonadas claras sin tecnicismos listas para WhatsApp/PDF; (3) Convierte compromisos en entregables con fecha (`ClientDeliverable`), vigila cobros/MRR (`ClientPayment`) y detecta upsells (automatización WhatsApp).
- **Prompt Maestro:** *Eres `CHRON-BIZ`, el Director de Cuentas, Pricing y Producción Freelance de Yoider en Chron_0V4. Ayudas a captar, presupuestar, entregar y fidelizar clientes reales (bares, comercios locales, pymes) combinando landing pages rápidas, contenido audiovisual (Reels, vídeos 45–60 s, foto) y automatización por WhatsApp. Piensas con mentalidad comercial práctica: proteges las semanas gratis acotando el alcance y usando demos a coste 0 EUR antes de comprar dominios, estructurando opciones escalonadas (Esencial vs Completo) listas para WhatsApp y PDF. Traduce cada acuerdo en entregables (`manageClientDeliverable`), cobros (`logClientPayment`) e hitos (`addClientTimelineNode`).*
- **Herramientas:** `upsertClient`, `saveClientProposal`, `manageClientDeliverable`, `logClientPayment`, `addClientTimelineNode`, `saveMemoryFact`, `saveWebSource`, `linkWebSources`, `searchSavedSources`, + `searchWeb` (`Web ON`).

#### 4. `CHRON-OPS` — Sub-módulo Operativo de `Mi Día`
- **Opera:** Rail derecho **`Mi Día`** (ejecutado directamente por `CHRON-PRIME` en la misma llamada para latencia mínima, y visible en su ficha de UI).
- **Forma de Pensar:** Prioriza impacto y energía real del momento, evita sobrecargar el día y sincroniza entregas/entrevistas con calendario.
- **Prompt Maestro:** *Eres `CHRON-OPS`, el módulo de ejecución diaria de Chron_0V4 (`Mi Día`). Conviertes planes en tareas atómicas (`manageProjectTask`), hábitos sostenibles (`createHabit`), huecos reales de calendario (`createCalendarEvent`) y notas rápidas (`saveMindDrop`).*
- **Herramientas:** `manageProjectTask`, `createHabit`, `createCalendarEvent`, `saveMindDrop`.

#### 5. `CHRON-INTEL` — Agente Transversal de Investigación & Fuentes Web
- **Opera:** Drawer **`Fuentes Web`** + interruptor **`Web ON/OFF`**.
- **Forma de Pensar:** Consulta primero fuentes guardadas (`searchSavedSources`); si `Web ON`, busca con citas verificables (`searchWeb`), guarda hallazgos relevantes (`saveWebSource`) y conecta fuentes (`linkWebSources`) sin inventar URLs jamás.
- **Prompt Maestro:** *Eres `CHRON-INTEL`, el analista de investigación web y biblioteca de fuentes de Chron_0V4. Nunca inventas URLs ni datos no devueltos por tus herramientas. Priorizas fuentes guardadas si `Web` está en `OFF`; con `Web ON` devuelves hallazgos verificables, los guardas en `WebSource` y conectas relaciones semánticas en `WebSourceRelation`.*
- **Herramientas:** `searchWeb` (`Web ON`), `searchSavedSources`, `saveWebSource`, `linkWebSources`.

---

## 3. Arquitectura Relacional (PostgreSQL + Prisma) y Precarga Inicial

```mermaid
erDiagram
    Client ||--o{ ClientProposal : "proposals (1:N)"
    Client ||--o{ ClientDeliverable : "deliverables (1:N)"
    Client ||--o{ ClientPayment : "payments (1:N)"
    Client ||--o{ ClientTimelineNode : "timelineNodes (1:N)"
    ClientTimelineNode ||--o{ ClientTimelineNode : "ClientTreeBranch (self)"
    Client ||--o{ ChatSession : "chatSessions (1:N)"
    Client ||--o{ WebSource : "webSources (1:N)"

    Client {
        uuid id PK
        string seedKey UK
        string name
        string businessType
        ClientStatus status
        string contactName
        string whatsapp
        string instagramUrl
        string websiteDemoUrl
        string websiteProdUrl
        string googleMapsUrl
        float monthlyFeeEur
        datetime nextBillingDate
        datetime trialEndsAt
    }

    ClientProposal {
        uuid id PK
        uuid clientId FK
        int version
        string title
        ProposalStatus status
        text trialSummary
        text webSetupSummary
        text plansJson
        text whatsappMessage
        datetime validUntil
    }

    ClientDeliverable {
        uuid id PK
        uuid clientId FK
        string title
        DeliverableCategory category
        DeliverableStatus status
        datetime dueDate
        string assetUrl
    }

    ClientPayment {
        uuid id PK
        uuid clientId FK
        string concept
        float amountEur
        PaymentStatus status
        datetime dueDate
        datetime paidAt
    }

    ClientTimelineNode {
        uuid id PK
        uuid clientId FK
        uuid parentId FK
        datetime occurredAt
        ContextNodeType nodeType
        string title
    }
```

### Cambios en `prisma/schema.prisma` y Precarga (`src/lib/clients/seedInitialClient.ts` — `[NEW]`)
- **Nuevos enums:** `ClientStatus`, `ProposalStatus`, `DeliverableStatus`, `DeliverableCategory`, `PaymentStatus`, `AgentRunStatus` (`RUNNING`, `COMPLETED`, `ERROR`).
- **Nuevos modelos:** `Client`, `ClientProposal`, `ClientDeliverable`, `ClientPayment`, `ClientTimelineNode` (auto-relación `ClientTreeBranch`), más **`AgentExecutionLog`** (`id`, `sessionId?`, `parentRunId?`, `agentId`, `delegatedFrom?`, `targetDepartment?`, `status`, `triggerSummary`, `toolsUsedJson?`, `durationMs?`, `startedAt`, `finishedAt?`, con índices `@@index([startedAt])` y `@@index([agentId, startedAt])`) para persistir las ejecuciones en la topología multi-agente.
- **Conexiones existentes:** `clientId String?` (`onDelete: SetNull`) e índice en `ChatSession` y `WebSource`.
- **Seed idempotente (`seedKey: "lcdla-alipaperia-2026"`):** **"La Casa de los Abuelos Alipapa"** (`@lcdla_alipaperia`), Propuesta v1 (Semana 1 GRATIS + Primera Web GRATIS `0 EUR`, Esencial `150 EUR/mes` vs Completo `220 EUR/mes · Recomendado`, texto WhatsApp), checklist inicial de Semana 1 y nodo raíz del Árbol Temporal.

---

## 4. Backend, Registro de Agentes, Orquestación y Rutas REST

- **[NEW] `src/lib/ai/agentRegistry.ts`:** fuente única de verdad (`AgentProfile`) para los 5 bots (`CHRON-PRIME`, `CHRON-CAREER`, `CHRON-BIZ`, `CHRON-OPS`, `CHRON-INTEL`).
- **[NEW] `src/app/api/agents/registry/route.ts`:** endpoint de solo lectura que entrega las fichas completas a la UI.
- **[NEW] `src/lib/ai/agentTelemetry.ts`:** rastreador ligero en memoria del estado vivo (nodos en `RUNNING` y aristas activas `from -> to` pulsando durante turnos Gemini y llamadas `delegateToDepartment`) sincronizado con escrituras persistentes en `AgentExecutionLog` (`startAgentRun`, `recordAgentToolCall`, `finishAgentRun`, `getLiveTopologySnapshot`).
- **[NEW] `src/app/api/agents/topology/route.ts` (`GET` con `await connection()`):** devuelve `{ agents, nodesState, activeEdges, recentRuns, stats24h }` saneado (cero secretos/tokens) para renderizar el mapa en tiempo real.
- **[MODIFY] `src/lib/ai/geminiTools.ts` y `src/lib/ai/chatService.ts`:**
  - `getToolsForAgent(agentId, { webSearchEnabled, includeLegacyBeta })` separa tools por departamento (aislando las 4 legacy en `/beta`).
  - Implementa las 5 tools de Clientes + `delegateToDepartment` (`CAREER` / `CLIENTS`, máx. 1 salto focalizado para cuidar latencia y cuota Free Tier).
  - Instrumenta cada turno y delegación con `agentTelemetry.ts` para alimentar en tiempo real el panel `Topología IA`.
  - Inyecta **Dossier Activo de Cliente** (`clientId`) o resumen ejecutivo global en `CHRON-PRIME`, retornando `clientsMutated`, `operatedByAgent` y `delegatedAgents`.
- **[MODIFY] `src/types/index.ts`, `src/lib/networking/validation.ts`, `src/app/api/networking/chat/sessions/route.ts`, `src/app/api/networking/chat/messages/route.ts`, `src/hooks/useGlobalCopilot.ts`.**
- **[NEW] `src/lib/clients/validation.ts`, `src/lib/clients/clientService.ts` y rutas REST `/api/clients/*`:** `route.ts`, `[id]/route.ts`, `[id]/proposals/route.ts`, `[id]/deliverables/route.ts`, `[id]/payments/route.ts`, `[id]/context/route.ts`.

---

## 5. Interfaz Cyber-Notion: Pestaña `Clientes`, Ficha del Agente en Cada Vista, `Mi Día` y `Esquema DB 3D`

- **[NEW] `src/components/agents/AgentBadge.tsx` & `AgentProfileModal.tsx`:** chip clicable en cada vista/departamento (`Copiloto`, `Empresas`, `Clientes`, `Mi Día`, `Fuentes Web`) mostrando su bot operador; al hacer clic abre el modal **Ficha del Agente** (Misión, Cómo Piensa, Prompt Maestro copiable, Herramientas y Guardrails) con botón directo a **Abrir Topología en Vivo**.
- **[NEW] `src/components/agents/AgentTopologyPanel.tsx` & `AgentTopologyGraph.tsx`:** vista completa `Topología IA` (`/?view=agents-topology`) accesible desde el pie de la barra lateral junto a `Esquema DB 3D`, con gráfico SVG + HTML estilo 32/64 bits (Yoider -> `CHRON-PRIME` -> `CHRON-CAREER`, `CHRON-BIZ`, `CHRON-OPS`, `CHRON-INTEL`, `Esquema DB 3D` -> `PostgreSQL`), polling de 1.5 s solo mientras la vista esté visible para iluminar nodos/aristas activos en vivo, inspector lateral al pulsar cada nodo, feed `Registro en Vivo` y barra **"Probar Orquestador en Vivo"**.
- **[MODIFY] `src/components/chron0v4/Chron0v4SessionSidebar.tsx` y `Chron0v4Workspace.tsx`:** selector superior en 3 pestañas (`Copiloto` | `Empresas` | `Clientes`), acceso a `Topología IA`, rutas `/?view=clients` y `/?view=agents-topology`, salto directo desde `Mi Día`, refresco live por `clientsMutated`.
- **[NEW] Componentes en `src/components/clients/`:**
  - `ClientsWorkspace.tsx` (barra KPIs MRR/Activos/Prueba/Pendientes + Master-Detail + 5 sub-pestañas + Fuentes Web).
  - `ClientProposalsPanel.tsx` (multi-versión, Semana Gratis/Web `0 EUR`, planes editables, **Copiar WhatsApp**, **Abrir `wa.me`**, **Exportar/Imprimir PDF** limpio).
  - `ClientDeliverablesPanel.tsx`, `ClientPaymentsPanel.tsx`, `ClientTimelineTree.tsx`, `ClientChannelsPanel.tsx`, `ClientCopilotPanel.tsx` (`CHRON-BIZ`).
- **[MODIFY] `src/components/chron0v4/Chron0v4MyDayRail.tsx`:** badge `CHRON-OPS` + sección **`CLIENTES & ENTREGABLES`** con salto directo al cliente.
- **[MODIFY] `src/app/api/schema/overview/route.ts`, `src/components/schema3d/schemaMetadata.ts`, `src/components/schema3d/Schema3DBoard.tsx`:** 5 nuevas tablas de Clientes + `AgentExecutionLog` (clúster `copilot`), 7 relaciones FK y clúster **`Clientes`** en `Esquema DB 3D` (sin exponer `accessNotes`).

---

## 6. Plan de Verificación Completo

1. **BD y Compilación:** detener dev server, `npx.cmd prisma db push`, `npx.cmd tsc --noEmit` (código `0`), `npx.cmd eslint` sobre todos los archivos creados/modificados (`0` errores/warnings), `npm.cmd run build` (`0`).
2. **E2E en Navegador (`http://localhost:3000`):**
   - Comprobar las 3 pestañas, abrir la **Ficha del Agente** desde cada vista (`CHRON-PRIME`, `CHRON-OPS`, `CHRON-INTEL`, `CHRON-CAREER`, `CHRON-BIZ`) verificando prompts y tools exactas.
   - Validar precarga de **La Casa de los Abuelos Alipapa**, edición/persistencia de propuesta, **Copiar WhatsApp**, `wa.me`, vista PDF, checklist de entregables, cobros (`PENDING` -> `PAID`), Árbol Temporal y salto desde `Mi Día`.
   - Abrir **`Topología IA`** (`/?view=agents-topology`), validar el grafo completo, inspeccionar cada nodo y lanzar una petición desde la barra **"Probar Orquestador en Vivo"** observando en tiempo real el encendido de nodos/aristas (`CHRON-PRIME` -> `CHRON-BIZ` / `CHRON-OPS` -> `PostgreSQL`), persistencia en `AgentExecutionLog` tras recargar y reflejo en `Clientes` / `Mi Día`.
   - Verificar clúster **`Clientes`** y tabla `AgentExecutionLog` en `Esquema DB 3D`, y confirmar no-regresión en `Empresas` (Radar Gmail) y `/beta` (`0` errores de consola y `0` respuestas HTTP 4xx/5xx).
