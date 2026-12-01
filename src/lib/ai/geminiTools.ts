import { Type, type FunctionDeclaration } from "@google/genai";
import { prisma } from "@/lib/prisma";
import { runGroundedWebSearch } from "@/lib/ai/webSearchService";
import {
  linkWebSources as persistLinkWebSources,
  listWebSources,
  upsertWebSource,
} from "@/lib/sources/sourceService";
import { sourceRelationTypeSchema } from "@/lib/sources/validation";
import {
  syncGmailThreadsForCompanies,
  syncGmailThreadsForLeads,
} from "@/lib/gmail/gmailClient";
import {
  createCompanyWithInitialData,
  createContact,
  createContextNode,
  findCompanyByIdOrName,
  saveCompanyEmailDraft as persistCompanyEmailDraft,
  updateCompany,
  updateContact,
} from "@/lib/companies/companyService";
import {
  createClientDeliverable,
  createClientPayment,
  createClientProposal,
  createClientTimelineNode,
  createClientWithInitialData,
  findClientByIdOrName,
  updateClient,
  updateClientDeliverable,
  updateClientPayment,
  updateClientProposal,
} from "@/lib/clients/clientService";
import {
  buildDailyCloseoutDigest,
  confirmDraftTimeBlocks,
  createTimeBlock,
  deleteTimeBlock,
  discardDraftTimeBlocks,
  getWeeklySchedule,
  proposeDayTimeBlocks,
  updateTimeBlock,
  upsertDailyReview,
} from "@/lib/planner/plannerService";
import { formatLocalTodayIso } from "@/components/chron0v4/dateUtils";
import { contextNodeTypeSchema } from "@/lib/companies/validation";
import {
  getLeadsSummary,
  listLeads,
  upsertLeadByCompany,
} from "@/lib/networking/leadService";
import {
  createCalendarEventToolSchema,
  createHabitToolSchema,
  leadStatusSchema,
  leadTierSchema,
  manageProjectTaskToolSchema,
  parseOptionalDateInput,
  saveMindDropToolSchema,
  slugifyMemoryKey,
  syncGmailToolSchema,
  updateLeadStatusToolSchema,
  upsertLeadToolSchema,
  upsertMemoryFactSchema,
} from "@/lib/networking/validation";
import type {
  AgentId,
  ClientPlanOption,
  ClientStatus,
  DeliverableCategory,
  DeliverableStatus,
  LeadStatus,
  LeadTier,
  PaymentStatus,
  ProposalStatus,
  StructuredMindResult,
  WebCitation,
} from "@/types";
import { z } from "zod";

export const NETWORKING_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "upsertCompanyLead",
    description:
      "Crea o actualiza una empresa o contacto profesional en el Tracker de Networking de CHRON0V4 (InproInnova 2026 u otros procesos). Úsala siempre que Yoider mencione una nueva empresa, persona de contacto, teléfono, email, stack o pida generar y guardar un borrador de correo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        leadId: {
          type: Type.STRING,
          description: "UUID del registro si ya se conoce (opcional).",
        },
        companyName: {
          type: Type.STRING,
          description: "Nombre oficial o comercial de la empresa (obligatorio).",
        },
        contactName: {
          type: Type.STRING,
          description: "Nombre y apellidos de la persona de contacto (ej. RRHH, CTO, Lead Dev).",
        },
        contactRole: {
          type: Type.STRING,
          description: "Cargo o departamento (ej. Head of Engineering, RRHH, CEO, Tech Lead).",
        },
        email: {
          type: Type.STRING,
          description: "Correo electrónico de contacto o selección.",
        },
        phone: {
          type: Type.STRING,
          description: "Teléfono directo o WhatsApp.",
        },
        websiteUrl: {
          type: Type.STRING,
          description: "URL de la web corporativa.",
        },
        portalUrl: {
          type: Type.STRING,
          description: "URL del portal de empleo / oferta (frecuente en Tier 3).",
        },
        sourceEvent: {
          type: Type.STRING,
          description: "Origen del contacto. Por defecto 'InproInnova 2026'.",
        },
        tier: {
          type: Type.STRING,
          enum: ["TIER_1", "TIER_2", "TIER_3"],
          description:
            "TIER_1: Peso pesado / contacto directo con nombre propio o RRHH. TIER_2: Stand / reclutamiento activo. TIER_3: Portal / folleto / QR.",
        },
        status: {
          type: Type.STRING,
          enum: [
            "PENDING",
            "DRAFT_READY",
            "SENT",
            "FOLLOW_UP",
            "INTERVIEW",
            "ARCHIVED",
          ],
          description:
            "Estado en Kanban: PENDING (Pendiente), DRAFT_READY (Borrador listo), SENT (Enviado esperando respuesta), FOLLOW_UP (Requiere mi respuesta), INTERVIEW (Entrevista), ARCHIVED (Archivado). Usa DRAFT_READY si guardas emailDraft sin enviar.",
        },
        techStack: {
          type: Type.STRING,
          description: "Tecnologías o enfoque detectado (ej. .NET, Next.js, IA, Ciberseguridad).",
        },
        conversationNotes: {
          type: Type.STRING,
          description: "Resumen de lo hablado o detalles útiles para personalizar el contacto.",
        },
        emailSubject: {
          type: Type.STRING,
          description: "Asunto propuesto para el correo personalizado.",
        },
        emailDraft: {
          type: Type.STRING,
          description: "Cuerpo completo del borrador de correo personalizado para Yoider.",
        },
        nextFollowUpAt: {
          type: Type.STRING,
          description: "Fecha ISO opcional para próximo seguimiento (ej. 2026-11-23).",
        },
      },
      required: ["companyName"],
    },
  },
  {
    name: "updateLeadStatus",
    description:
      "Actualiza rápidamente el estado, borrador de correo o notas de una empresa ya existente en el Tracker de Networking.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        leadId: {
          type: Type.STRING,
          description: "ID del lead si está disponible.",
        },
        companyName: {
          type: Type.STRING,
          description: "Nombre de la empresa para buscarla en el Tracker si no se pasa leadId.",
        },
        status: {
          type: Type.STRING,
          enum: [
            "PENDING",
            "DRAFT_READY",
            "SENT",
            "FOLLOW_UP",
            "INTERVIEW",
            "ARCHIVED",
          ],
          description:
            "Nuevo estado en el flujo Kanban: PENDING, DRAFT_READY, SENT (Enviado), FOLLOW_UP (Requiere mi respuesta), INTERVIEW (Entrevista) o ARCHIVED.",
        },
        emailSubject: {
          type: Type.STRING,
          description: "Asunto actualizado del correo (opcional).",
        },
        emailDraft: {
          type: Type.STRING,
          description: "Cuerpo actualizado del correo (opcional).",
        },
        conversationNotes: {
          type: Type.STRING,
          description: "Nota adicional que se añade al historial del contacto (opcional).",
        },
        nextFollowUpAt: {
          type: Type.STRING,
          description: "Fecha ISO del próximo seguimiento (opcional).",
        },
      },
      required: ["status"],
    },
  },
  {
    name: "saveMemoryFact",
    description:
      "Guarda o actualiza en la memoria persistente a largo plazo (MemoryFact) un hecho importante sobre Yoider, sus proyectos (CHRON0V4, Impulsar, Tuma_Z, QU4S4RT), objetivos, preferencias o decisiones estratégicas para recordarlo en todas las futuras sesiones.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: {
          type: Type.STRING,
          description:
            "Clave estable en formato categoria.identificador (ej. 'project.impulsar_milestone' o 'preference.email_tone'). Si no se indica, se genera desde título y categoría.",
        },
        category: {
          type: Type.STRING,
          enum: [
            "PROFILE",
            "PROJECT",
            "CONTACT",
            "EVENT",
            "PREFERENCE",
            "GOAL",
            "STRATEGY",
          ],
          description: "Categoría del hecho a recordar.",
        },
        title: {
          type: Type.STRING,
          description: "Título corto descriptivo del recuerdo.",
        },
        content: {
          type: Type.STRING,
          description: "Contenido concreto, denso y útil del hecho a recordar.",
        },
        importance: {
          type: Type.INTEGER,
          description: "Nivel de prioridad de 1 a 10 (por defecto 7; 9-10 para hechos críticos).",
        },
      },
      required: ["category", "title", "content"],
    },
  },
  {
    name: "listLeadsSummary",
    description:
      "Consulta la lista y métricas actuales del Tracker de Networking (empresas por Tier y Estado) para ayudar a Yoider a priorizar qué enviar hoy.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tier: {
          type: Type.STRING,
          enum: ["TIER_1", "TIER_2", "TIER_3"],
          description: "Filtrar opcionalmente por Tier.",
        },
        status: {
          type: Type.STRING,
          enum: [
            "PENDING",
            "DRAFT_READY",
            "SENT",
            "FOLLOW_UP",
            "INTERVIEW",
            "ARCHIVED",
          ],
          description: "Filtrar opcionalmente por Estado.",
        },
      },
    },
  },
  {
    name: "syncGmailFollowUps",
    description:
      "Solo lectura/sincronización: lee hilos de Gmail relacionados con las empresas del Tracker para detectar respuestas entrantes (moviendo a FOLLOW_UP 'Requiere mi respuesta') o envíos previos de Yoider (marcando SENT 'Enviado'). El chatbot nunca puede enviar correos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        leadId: {
          type: Type.STRING,
          description: "ID específico del lead a sincronizar (opcional).",
        },
        companyName: {
          type: Type.STRING,
          description: "Nombre de la empresa si se quiere sincronizar solo una (opcional).",
        },
      },
    },
  },
  {
    name: "manageProjectTask",
    description:
      "Lista, crea o actualiza tareas en el Panel de Tareas global (Operaciones 2.0) almacenadas en PostgreSQL.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: ["list", "create", "update"],
          description: "Acción: 'list' para consultar, 'create' para crear nueva, 'update' para cambiar estado/prioridad.",
        },
        taskId: {
          type: Type.STRING,
          description: "UUID de la tarea (opcional en update si se indica title).",
        },
        title: {
          type: Type.STRING,
          description: "Título de la tarea (obligatorio al crear; en update sirve para buscar coincidencia).",
        },
        description: {
          type: Type.STRING,
          description: "Descripción o notas técnicas de la tarea.",
        },
        priority: {
          type: Type.STRING,
          enum: ["HIGH", "MEDIUM", "LOW"],
          description: "Prioridad: HIGH, MEDIUM o LOW.",
        },
        status: {
          type: Type.STRING,
          enum: ["TODO", "IN_PROGRESS", "DONE"],
          description: "Estado: TODO (Pendiente), IN_PROGRESS (En curso) o DONE (Hecha).",
        },
        category: {
          type: Type.STRING,
          enum: ["CONFIG", "NETWORKING", "IA", "CALIDAD", "UX", "GENERAL"],
          description: "Categoría de la tarea.",
        },
        dueDate: {
          type: Type.STRING,
          description: "Fecha objetivo opcional (ej. YYYY-MM-DD).",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "createHabit",
    description:
      "Crea un nuevo hábito recurrente en la Matriz de Hábitos de ChroN0V4 (Operaciones / Hábitos).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Nombre del hábito (ej. Repasar arquitectura .NET 30m).",
        },
        description: {
          type: Type.STRING,
          description: "Descripción breve opcional.",
        },
        category: {
          type: Type.STRING,
          description: "Categoría (ej. CÓDIGO, SALUD, MENTE, INGLÉS).",
        },
        icon: {
          type: Type.STRING,
          description: "Emoji representativo (ej. 💻, 📚, 🏃).",
        },
        xpReward: {
          type: Type.INTEGER,
          description: "Puntos XP otorgados al completarlo (por defecto 15).",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "createCalendarEvent",
    description:
      "Agenda un evento, entrevista, turno o bloque de foco en el Calendario Mensual de ChroN0V4.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Título del evento o cita.",
        },
        date: {
          type: Type.STRING,
          description: "Fecha en formato YYYY-MM-DD (obligatorio).",
        },
        startTime: {
          type: Type.STRING,
          description: "Hora de inicio opcional (ej. 10:00).",
        },
        endTime: {
          type: Type.STRING,
          description: "Hora de fin opcional (ej. 11:00).",
        },
        category: {
          type: Type.STRING,
          description: "Categoría (ej. ENTREVISTA, FOCO, PERSONAL, TRABAJO).",
        },
        description: {
          type: Type.STRING,
          description: "Notas o detalles del evento.",
        },
      },
      required: ["title", "date"],
    },
  },
  {
    name: "saveMindDrop",
    description:
      "Guarda y estructura una idea, nota rápida o proyecto en el inbox de Drop Mind AI.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        rawInput: {
          type: Type.STRING,
          description: "Idea o pensamiento capturado.",
        },
        refinedTitle: {
          type: Type.STRING,
          description: "Título breve estructurado.",
        },
        category: {
          type: Type.STRING,
          description: "Categoría corta (ej. Código, Negocio, Personal).",
        },
        suggestedType: {
          type: Type.STRING,
          enum: ["HABIT", "PROJECT", "TASK", "NOTE"],
          description: "Tipo de captura.",
        },
        actionSteps: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Lista de 2-3 pasos accionables.",
        },
      },
      required: ["rawInput"],
    },
  },
  {
    name: "upsertCompanyProfile",
    description:
      "Crea o actualiza una empresa en el modelo relacional (tabla Company), incluyendo su resumen general, sector, stack, tier y estado.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyId: { type: Type.STRING, description: "UUID si ya existe la empresa." },
        name: { type: Type.STRING, description: "Nombre de la empresa (obligatorio)." },
        sector: { type: Type.STRING, description: "Sector o actividad principal." },
        websiteUrl: { type: Type.STRING, description: "URL de la web corporativa." },
        portalUrl: { type: Type.STRING, description: "URL de portal o candidatura." },
        sourceEvent: { type: Type.STRING, description: "Origen o evento de contacto." },
        tier: { type: Type.STRING, enum: ["TIER_1", "TIER_2", "TIER_3"] },
        status: {
          type: Type.STRING,
          enum: ["PENDING", "DRAFT_READY", "SENT", "FOLLOW_UP", "INTERVIEW", "ARCHIVED"],
        },
        techStack: { type: Type.STRING, description: "Tecnologías detectadas." },
        generalSummary: {
          type: Type.STRING,
          description: "Resumen general vivo de qué es la empresa y qué buscamos con ella.",
        },
        nextFollowUpAt: { type: Type.STRING, description: "Fecha ISO de próximo seguimiento." },
      },
      required: ["name"],
    },
  },
  {
    name: "upsertCompanyContact",
    description:
      "Añade o actualiza una persona o buzón de contacto (RRHH, CTO, directivo) en la tabla CompanyContact (relación 1:N con Company).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyId: { type: Type.STRING, description: "UUID de la empresa (si se conoce)." },
        companyName: { type: Type.STRING, description: "Nombre de la empresa si no pasas companyId." },
        contactId: { type: Type.STRING, description: "UUID del contacto si deseas actualizar uno existente." },
        name: { type: Type.STRING, description: "Nombre del contacto o buzón (obligatorio)." },
        role: { type: Type.STRING, description: "Cargo o área (ej. RRHH, CTO, Lead Dev)." },
        email: { type: Type.STRING, description: "Correo electrónico directo." },
        phone: { type: Type.STRING, description: "Teléfono o WhatsApp." },
        linkedinUrl: { type: Type.STRING, description: "Perfil de LinkedIn." },
        isPrimary: { type: Type.BOOLEAN, description: "Si debe marcarse como contacto principal." },
        notes: { type: Type.STRING, description: "Notas específicas sobre esta persona." },
      },
      required: ["name"],
    },
  },
  {
    name: "saveCompanyEmailDraft",
    description:
      "Redacta y guarda un borrador de correo en CompanyEmail (direction='DRAFT') vinculado a la empresa y contacto destinatario. NUNCA envía correos autónomamente; solo prepara el borrador para revisión y envío manual de Yoider.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyId: { type: Type.STRING, description: "UUID de la empresa." },
        companyName: { type: Type.STRING, description: "Nombre de la empresa si no pasas companyId." },
        draftId: { type: Type.STRING, description: "UUID del borrador si deseas actualizar uno existente." },
        contactId: { type: Type.STRING, description: "UUID del contacto destinatario en CompanyContact." },
        toEmail: { type: Type.STRING, description: "Correo electrónico destinatario." },
        subject: { type: Type.STRING, description: "Asunto claro y profesional del correo." },
        body: { type: Type.STRING, description: "Cuerpo completo del correo personalizado para Yoider." },
      },
      required: ["subject", "body"],
    },
  },
  {
    name: "addCompanyContextNode",
    description:
      "Añade un hito, nota o síntesis al Árbol Temporal de Contexto (CompanyContextNode) de una empresa con fecha, título, descripción y nodo padre opcional para ramificaciones.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyId: { type: Type.STRING, description: "UUID de la empresa." },
        companyName: { type: Type.STRING, description: "Nombre de la empresa si no pasas companyId." },
        parentId: { type: Type.STRING, description: "UUID opcional del nodo padre si este evento deriva de uno anterior." },
        occurredAt: { type: Type.STRING, description: "Fecha/hora ISO opcional (ej. 2026-11-22T12:00:00Z). Por defecto ahora." },
        nodeType: {
          type: Type.STRING,
          enum: ["OVERVIEW", "NOTE", "EMAIL_SENT", "EMAIL_REPLY", "CALL", "MEETING", "MILESTONE", "AI_SUMMARY"],
          description: "Tipo de nodo en el árbol temporal.",
        },
        title: { type: Type.STRING, description: "Título corto del hito o actualización." },
        description: { type: Type.STRING, description: "Detalle contextual completo." },
      },
      required: ["title", "description"],
    },
  },
  {
    name: "syncCompanyGmailHistory",
    description:
      "Solo lectura/sincronización: consulta hilos de Gmail vinculados a los contactos de la empresa para registrar correos entrantes o salientes en CompanyEmail y nodos en el Árbol Temporal. Nunca envía correos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyId: { type: Type.STRING, description: "UUID de empresa específica (opcional)." },
        companyName: { type: Type.STRING, description: "Nombre de empresa si no pasas companyId." },
      },
    },
  },
  {
    name: "saveWebSource",
    description:
      "Guarda o actualiza una fuente web útil (URL, título, resumen, extracto y etiquetas) en la tabla WebSource vinculada opcionalmente a una empresa o al chat actual para reutilizarla en futuras conversaciones.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: "URL completa http/https de la fuente (obligatorio)." },
        title: { type: Type.STRING, description: "Título descriptivo de la fuente." },
        summary: { type: Type.STRING, description: "Resumen clave de lo que aporta esta fuente." },
        excerpt: { type: Type.STRING, description: "Fragmento o cita importante extraída." },
        tags: { type: Type.STRING, description: "Etiquetas separadas por comas (ej. ia, sepe, empresa)." },
        sourceQuery: { type: Type.STRING, description: "Consulta web con la que se encontró (opcional)." },
        companyId: { type: Type.STRING, description: "UUID opcional de la empresa relacionada." },
        clientId: { type: Type.STRING, description: "UUID opcional del cliente relacionado." },
        contextNodeId: { type: Type.STRING, description: "UUID opcional del nodo en Árbol Temporal." },
      },
      required: ["url"],
    },
  },
  {
    name: "linkWebSources",
    description:
      "Relaciona dos fuentes web guardadas (tabla WebSourceRelation) para construir conocimiento conectado entre investigaciones, empresas o clientes.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fromSourceId: { type: Type.STRING, description: "UUID de la fuente origen." },
        toSourceId: { type: Type.STRING, description: "UUID de la fuente destino." },
        relationType: {
          type: Type.STRING,
          enum: ["RELATED", "SUPPORTS", "EXTENDS", "CONTRADICTS", "COMPETITOR", "REFERENCE"],
          description: "Tipo de relación entre ambas fuentes.",
        },
        note: { type: Type.STRING, description: "Explicación breve de cómo se relacionan." },
      },
      required: ["fromSourceId", "toSourceId"],
    },
  },
  {
    name: "searchSavedSources",
    description:
      "Busca en las fuentes web ya guardadas en PostgreSQL (WebSource y WebSourceRelation) para recuperar enlaces y cruzar conocimiento sin depender de una nueva búsqueda web.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Texto, dominio o tema a buscar." },
        companyId: { type: Type.STRING, description: "Filtrar por UUID de empresa (opcional)." },
        clientId: { type: Type.STRING, description: "Filtrar por UUID de cliente (opcional)." },
        tag: { type: Type.STRING, description: "Filtrar por etiqueta (opcional)." },
      },
    },
  },
];

export const CLIENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "upsertClient",
    description:
      "Crea o actualiza un cliente freelance/agencia en la tabla relacional Client (separada de Empresas de empleo): datos del negocio, estado del pipeline, WhatsApp, Instagram, URLs web, cuota mensual y resumen general.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clientId: { type: Type.STRING, description: "UUID del cliente si ya existe." },
        name: { type: Type.STRING, description: "Nombre comercial del cliente (obligatorio)." },
        businessType: { type: Type.STRING, description: "Sector o tipo de negocio (ej. Bar / Restaurante)." },
        status: {
          type: Type.STRING,
          enum: ["PROSPECT", "PROPOSAL_SENT", "FREE_TRIAL", "ACTIVE", "PAUSED", "CLOSED"],
        },
        contactName: { type: Type.STRING, description: "Nombre de contacto principal." },
        contactRole: { type: Type.STRING, description: "Cargo o relación (ej. Dueña, Gerente)." },
        whatsapp: { type: Type.STRING, description: "Teléfono WhatsApp con prefijo si se conoce." },
        email: { type: Type.STRING, description: "Correo electrónico del cliente." },
        instagramUrl: { type: Type.STRING, description: "URL o usuario de Instagram." },
        websiteDemoUrl: { type: Type.STRING, description: "URL de prueba/demo gratuita." },
        websiteProdUrl: { type: Type.STRING, description: "URL definitiva publicada." },
        googleMapsUrl: { type: Type.STRING, description: "Enlace a ficha de Google Maps." },
        monthlyFeeEur: { type: Type.NUMBER, description: "Cuota mensual acordada en euros (0 si aún está en propuesta)." },
        nextBillingDate: { type: Type.STRING, description: "Fecha ISO de próximo cobro mensual." },
        trialEndsAt: { type: Type.STRING, description: "Fecha ISO de fin de semana gratuita." },
        generalSummary: { type: Type.STRING, description: "Resumen estratégico del cliente, acuerdo y oportunidades." },
        accessNotes: { type: Type.STRING, description: "Referencias operativas o dominios (NUNCA contraseñas en claro)." },
      },
      required: ["name"],
    },
  },
  {
    name: "saveClientProposal",
    description:
      "Crea o actualiza una propuesta/presupuesto versionado en ClientProposal con bloque de prueba gratis, web inicial, planes/precios y mensaje listo para WhatsApp. Nunca envía mensajes automáticamente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clientId: { type: Type.STRING, description: "UUID del cliente." },
        clientName: { type: Type.STRING, description: "Nombre del cliente si no pasas clientId." },
        proposalId: { type: Type.STRING, description: "UUID si actualizas una propuesta existente." },
        title: { type: Type.STRING, description: "Título de la propuesta (ej. Propuesta Redes + Web)." },
        status: { type: Type.STRING, enum: ["DRAFT", "SENT", "ACCEPTED", "REJECTED"] },
        trialSummary: { type: Type.STRING, description: "Detalle de la semana gratis o prueba sin compromiso." },
        webSetupSummary: { type: Type.STRING, description: "Condiciones de creación de web / landing inicial." },
        plans: {
          type: Type.ARRAY,
          description: "Lista de planes ofrecidos (ej. Esencial 150 EUR, Completo 220 EUR).",
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              priceEur: { type: Type.NUMBER },
              billingCycle: { type: Type.STRING, enum: ["MONTHLY", "ONE_TIME"] },
              recommended: { type: Type.BOOLEAN },
              features: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["name", "priceEur"],
          },
        },
        whatsappMessage: { type: Type.STRING, description: "Mensaje completo formateado para copiar y enviar por WhatsApp." },
        notes: { type: Type.STRING, description: "Notas internas sobre margen o estrategia de cierre." },
        validUntil: { type: Type.STRING, description: "Fecha ISO límite de validez de la propuesta." },
      },
      required: ["title"],
    },
  },
  {
    name: "manageClientDeliverable",
    description:
      "Crea o actualiza un entregable del checklist del cliente en ClientDeliverable (Reels, vídeo 45-60s, fotos, web demo, automatización).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: ["create", "update"] },
        clientId: { type: Type.STRING, description: "UUID del cliente." },
        clientName: { type: Type.STRING, description: "Nombre del cliente." },
        deliverableId: { type: Type.STRING, description: "UUID del entregable si action='update'." },
        title: { type: Type.STRING, description: "Descripción concreta del entregable." },
        category: { type: Type.STRING, enum: ["REEL", "VIDEO", "PHOTO", "WEB", "AUTOMATION", "OTHER"] },
        status: { type: Type.STRING, enum: ["TODO", "IN_PROGRESS", "REVIEW", "DELIVERED"] },
        dueDate: { type: Type.STRING, description: "Fecha límite ISO (ej. 2026-11-28)." },
        notes: { type: Type.STRING, description: "Notas de rodaje, edición o alcance." },
        assetUrl: { type: Type.STRING, description: "Enlace opcional a Drive/demo/recurso." },
      },
      required: ["action"],
    },
  },
  {
    name: "logClientPayment",
    description:
      "Registra o actualiza un cobro en ClientPayment (cuota mensual, alta web o automatización) para llevar control de MRR y pendientes.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: ["create", "update"] },
        clientId: { type: Type.STRING, description: "UUID del cliente." },
        clientName: { type: Type.STRING, description: "Nombre del cliente." },
        paymentId: { type: Type.STRING, description: "UUID del pago si action='update'." },
        concept: { type: Type.STRING, description: "Concepto del cobro (ej. Mensualidad Diciembre 2026)." },
        amountEur: { type: Type.NUMBER, description: "Importe en euros." },
        status: { type: Type.STRING, enum: ["PENDING", "PAID", "OVERDUE", "CANCELLED"] },
        dueDate: { type: Type.STRING, description: "Fecha ISO de vencimiento." },
        paidAt: { type: Type.STRING, description: "Fecha ISO de cobro efectivo." },
        method: { type: Type.STRING, description: "Método (Bizum, Transferencia, Efectivo, Stripe)." },
        notes: { type: Type.STRING, description: "Observaciones del pago." },
      },
      required: ["action"],
    },
  },
  {
    name: "addClientTimelineNode",
    description:
      "Añade un hito cronológico o ramificado (ClientTimelineNode) en el Árbol Temporal de un cliente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        clientId: { type: Type.STRING, description: "UUID del cliente." },
        clientName: { type: Type.STRING, description: "Nombre del cliente." },
        parentId: { type: Type.STRING, description: "UUID opcional del nodo padre para ramificar." },
        occurredAt: { type: Type.STRING, description: "Fecha ISO opcional." },
        nodeType: {
          type: Type.STRING,
          enum: ["OVERVIEW", "NOTE", "EMAIL_SENT", "EMAIL_REPLY", "CALL", "MEETING", "MILESTONE", "AI_SUMMARY"],
        },
        title: { type: Type.STRING, description: "Título breve del hito." },
        description: { type: Type.STRING, description: "Detalle contextual completo." },
      },
      required: ["title", "description"],
    },
  },
];

export const DELEGATE_TO_DEPARTMENT_DECLARATION: FunctionDeclaration = {
  name: "delegateToDepartment",
  description:
    "Delega una subtarea especializada al agente de departamento correspondiente: CAREER (CHRON-CAREER para pestaña Empresas/Empleo) o CLIENTS (CHRON-BIZ para pestaña Clientes/Proyectos/Presupuestos). Úsala desde CHRON-PRIME en lugar de mezclar dominios.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      department: {
        type: Type.STRING,
        enum: ["CAREER", "CLIENTS"],
        description: "CAREER para empleo/empresas; CLIENTS para clientes freelance, presupuestos, entregables o cobros.",
      },
      instruction: {
        type: Type.STRING,
        description: "Instrucción clara y completa de lo que debe ejecutar o consultar el especialista.",
      },
      entityHint: {
        type: Type.STRING,
        description: "Nombre o UUID opcional de la empresa o cliente al que aplicar la acción (ej. 'La Casa de los Abuelos Alipapa' o 'Stratos').",
      },
    },
    required: ["department", "instruction"],
  },
};

export const WEB_SEARCH_FUNCTION_DECLARATION: FunctionDeclaration = {
  name: "searchWeb",
  description:
    "Busca información actualizada en la web en tiempo real usando Google Search Grounding y devuelve síntesis y URLs reales citables. Disponible únicamente cuando Yoider activó el interruptor Web en este chat.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: { type: Type.STRING, description: "Consulta de búsqueda clara y específica." },
      focus: { type: Type.STRING, description: "Enfoque opcional (ej. stack técnico, ofertas recientes, noticias 2026)." },
    },
    required: ["query"],
  },
};

export const PLANNER_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "getDailyCloseoutDigest",
    description:
      "Recopila el estado real completo de un día (por defecto hoy) para hacer el Cierre del Día: hábitos cumplidos/pendientes, tareas terminadas hoy y pendientes, bloques TimeBlock, eventos de calendario, entregables próximos de clientes y extracto de conversaciones de hoy.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: "Fecha YYYY-MM-DD opcional (por defecto hoy).",
        },
      },
    },
  },
  {
    name: "saveDailyReview",
    description:
      "Guarda o actualiza en DailyReview el resumen oficial del Cierre del Día con qué se hizo, logros, pendientes y foco del día siguiente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: "Fecha YYYY-MM-DD del cierre (por defecto hoy).",
        },
        summary: {
          type: Type.STRING,
          description: "Resumen claro en 2-4 frases de lo logrado en el día.",
        },
        wins: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Lista de logros concretos del día.",
        },
        pending: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Lista de pendientes o frentes abiertos para retomar.",
        },
        nextFocus: {
          type: Type.STRING,
          description: "Prioridad principal o recomendación para mañana.",
        },
        energyScore: {
          type: Type.NUMBER,
          description: "Nivel de energía opcional del 1 al 5.",
        },
      },
      required: ["summary"],
    },
  },
  {
    name: "getWeeklySchedule",
    description:
      "Consulta la tabla semanal completa de Time Blocking (bloques TimeBlock incluidos borradores DRAFT y turnos nocturnos que cruzan medianoche, CalendarEvent de la semana, métricas, tareas pendientes y hábitos) para planificar mañana o la semana sin solapamientos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: "Fecha YYYY-MM-DD de referencia (ej. fecha de mañana).",
        },
        weekStart: {
          type: Type.STRING,
          description: "Lunes de la semana YYYY-MM-DD (opcional).",
        },
      },
    },
  },
  {
    name: "proposeDayTimeBlocks",
    description:
      "Inserta una propuesta visual de bloques de tiempo en estado DRAFT sobre la tabla de un día concreto para que Yoider la vea y confirme en 1 clic o pida ajustes. Soporta bloques nocturnos que cruzan medianoche (ej. startTime='19:30', endTime='01:00').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: "Fecha YYYY-MM-DD a planificar (ej. mañana).",
        },
        replaceExistingDrafts: {
          type: Type.BOOLEAN,
          description: "Si true (recomendado), reemplaza borradores DRAFT previos de esa fecha sin tocar bloques ya confirmados.",
        },
        blocks: {
          type: Type.ARRAY,
          description: "Bloques horarios propuestos en formato 24h HH:mm.",
          items: {
            type: Type.OBJECT,
            properties: {
              startTime: { type: Type.STRING, description: "Hora inicio HH:mm (ej. 10:00 o 19:30)." },
              endTime: { type: Type.STRING, description: "Hora fin HH:mm (ej. 12:00 o 01:00)." },
              title: { type: Type.STRING, description: "Título claro del bloque." },
              notes: { type: Type.STRING, description: "Objetivo o checklist corto del bloque." },
              category: {
                type: Type.STRING,
                enum: ["WORK", "PROJECT", "CLIENT", "CAREER", "HABIT", "REST", "PERSONAL"],
              },
              projectLabel: {
                type: Type.STRING,
                description: "Nombre de proyecto opcional (ej. Chron_0V4, Alipapa Web).",
              },
              taskId: { type: Type.STRING },
              habitId: { type: Type.STRING },
              clientId: { type: Type.STRING },
              companyId: { type: Type.STRING },
            },
            required: ["startTime", "endTime", "title", "category"],
          },
        },
      },
      required: ["date", "blocks"],
    },
  },
  {
    name: "manageTimeBlock",
    description:
      "Crea, edita, cambia estado, elimina o confirma/descarta borradores DRAFT en TimeBlock (ej. tras confirmar la propuesta con Yoider).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: ["create", "update", "set_status", "delete", "confirm_drafts", "discard_drafts"],
        },
        id: { type: Type.STRING, description: "UUID del bloque (para update/set_status/delete)." },
        date: { type: Type.STRING, description: "Fecha YYYY-MM-DD." },
        startTime: { type: Type.STRING, description: "Hora inicio HH:mm (24h)." },
        endTime: { type: Type.STRING, description: "Hora fin HH:mm (24h)." },
        title: { type: Type.STRING },
        notes: { type: Type.STRING },
        category: {
          type: Type.STRING,
          enum: ["WORK", "PROJECT", "CLIENT", "CAREER", "HABIT", "REST", "PERSONAL"],
        },
        status: {
          type: Type.STRING,
          enum: ["DRAFT", "PLANNED", "IN_PROGRESS", "COMPLETED", "SKIPPED"],
        },
        projectLabel: { type: Type.STRING },
        taskId: { type: Type.STRING },
        habitId: { type: Type.STRING },
        clientId: { type: Type.STRING },
        companyId: { type: Type.STRING },
      },
      required: ["action"],
    },
  },
];

const ALL_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  ...NETWORKING_FUNCTION_DECLARATIONS,
  ...CLIENT_FUNCTION_DECLARATIONS,
  ...PLANNER_FUNCTION_DECLARATIONS,
  DELEGATE_TO_DEPARTMENT_DECLARATION,
  WEB_SEARCH_FUNCTION_DECLARATION,
];

const DECLARATION_MAP = new Map<string, FunctionDeclaration>(
  ALL_FUNCTION_DECLARATIONS.map((decl) => [decl.name || "", decl])
);

function pickDeclarations(names: string[]): FunctionDeclaration[] {
  return names
    .map((n) => DECLARATION_MAP.get(n))
    .filter((d): d is FunctionDeclaration => Boolean(d));
}

const PRIME_BASE_TOOL_NAMES = [
  "getDailyCloseoutDigest",
  "saveDailyReview",
  "getWeeklySchedule",
  "proposeDayTimeBlocks",
  "manageTimeBlock",
  "manageProjectTask",
  "createHabit",
  "createCalendarEvent",
  "saveMindDrop",
  "saveMemoryFact",
  "delegateToDepartment",
  "saveWebSource",
  "linkWebSources",
  "searchSavedSources",
];

const LEGACY_BETA_TOOL_NAMES = [
  "upsertCompanyLead",
  "updateLeadStatus",
  "listLeadsSummary",
  "syncGmailFollowUps",
];

const CAREER_TOOL_NAMES = [
  "upsertCompanyProfile",
  "upsertCompanyContact",
  "saveCompanyEmailDraft",
  "addCompanyContextNode",
  "syncCompanyGmailHistory",
  "saveMemoryFact",
  "saveWebSource",
  "linkWebSources",
  "searchSavedSources",
];

const BIZ_TOOL_NAMES = [
  "upsertClient",
  "saveClientProposal",
  "manageClientDeliverable",
  "logClientPayment",
  "addClientTimelineNode",
  "saveMemoryFact",
  "saveWebSource",
  "linkWebSources",
  "searchSavedSources",
];

const OPS_TOOL_NAMES = [
  "getDailyCloseoutDigest",
  "saveDailyReview",
  "getWeeklySchedule",
  "proposeDayTimeBlocks",
  "manageTimeBlock",
  "manageProjectTask",
  "createHabit",
  "createCalendarEvent",
  "saveMindDrop",
];

const INTEL_TOOL_NAMES = [
  "saveWebSource",
  "linkWebSources",
  "searchSavedSources",
];

export function getToolsForAgent(
  agentId: AgentId,
  options: { webSearchEnabled: boolean; includeLegacyBeta?: boolean }
): FunctionDeclaration[] {
  let names: string[];
  switch (agentId) {
    case "CHRON-CAREER":
      names = [...CAREER_TOOL_NAMES];
      break;
    case "CHRON-BIZ":
      names = [...BIZ_TOOL_NAMES];
      break;
    case "CHRON-OPS":
      names = [...OPS_TOOL_NAMES];
      break;
    case "CHRON-INTEL":
      names = [...INTEL_TOOL_NAMES];
      break;
    case "CHRON-PRIME":
    default:
      names = options.includeLegacyBeta
        ? [...PRIME_BASE_TOOL_NAMES, ...LEGACY_BETA_TOOL_NAMES]
        : [...PRIME_BASE_TOOL_NAMES];
      break;
  }

  if (options.webSearchEnabled) {
    names.push("searchWeb");
  }

  return pickDeclarations(names);
}

export function getCopilotFunctionDeclarations(options: {
  webSearchEnabled: boolean;
}): FunctionDeclaration[] {
  return getToolsForAgent("CHRON-PRIME", {
    webSearchEnabled: options.webSearchEnabled,
    includeLegacyBeta: true,
  });
}

export interface DelegationRequestArgs {
  department: "CAREER" | "CLIENTS";
  instruction: string;
  entityHint?: string;
  parentRunId?: string | null;
  sessionId?: string;
  webSearchEnabled?: boolean;
}

export interface ToolExecutionContext {
  sessionId?: string;
  companyId?: string | null;
  clientId?: string | null;
  parentRunId?: string | null;
  webSearchEnabled?: boolean;
  delegationHandler?: (args: DelegationRequestArgs) => Promise<ExecutedToolResult>;
}

export interface ExecutedToolResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  error?: string;
  citations?: WebCitation[];
  mutatedLeads: boolean;
  mutatedMemory: boolean;
  mutatedCompanies?: boolean;
  mutatedClients?: boolean;
  mutatedSources?: boolean;
  mutatedTasks?: boolean;
  mutatedHabits?: boolean;
  mutatedEvents?: boolean;
  mutatedDrops?: boolean;
  mutatedPlanner?: boolean;
  delegatedTo?: AgentId;
}

type ToolHandler = (
  args: Record<string, unknown>,
  context?: ToolExecutionContext
) => Promise<ExecutedToolResult>;

const listLeadsArgsSchema = z.object({
  tier: leadTierSchema.optional(),
  status: leadStatusSchema.optional(),
});

async function findLeadByIdOrCompanyName(
  leadId?: string,
  companyName?: string
) {
  if (leadId) {
    return prisma.companyLead.findUnique({ where: { id: leadId } });
  }
  if (companyName) {
    return prisma.companyLead.findFirst({
      where: {
        companyName: {
          equals: companyName.trim(),
          mode: "insensitive",
        },
      },
    });
  }
  return null;
}

// Modular registry with CRM + Gmail API tools
const TOOL_HANDLERS: Record<string, ToolHandler> = {
  async upsertCompanyLead(rawArgs) {
    const parsed = upsertLeadToolSchema.parse(rawArgs);
    const { action, lead } = await upsertLeadByCompany(parsed);
    return {
      ok: true,
      summary: `${action === "created" ? "Creada" : "Actualizada"} ${lead.companyName} (${lead.tier} · ${lead.status})`,
      data: {
        action,
        id: lead.id,
        companyName: lead.companyName,
        contactName: lead.contactName,
        tier: lead.tier,
        status: lead.status,
        hasEmailDraft: Boolean(lead.emailDraft),
      },
      mutatedLeads: true,
      mutatedMemory: false,
    };
  },

  async updateLeadStatus(rawArgs) {
    const parsed = updateLeadStatusToolSchema.parse(rawArgs);
    const existing = await findLeadByIdOrCompanyName(
      parsed.leadId,
      parsed.companyName
    );

    if (!existing) {
      return {
        ok: false,
        summary: `No se encontró la empresa "${parsed.companyName || parsed.leadId}"`,
        error: `No existe ninguna empresa llamada "${parsed.companyName || parsed.leadId}" en el Tracker.`,
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const nextFollowUp = parseOptionalDateInput(parsed.nextFollowUpAt);
    const mergedNotes =
      parsed.conversationNotes && existing.conversationNotes
        ? existing.conversationNotes.includes(parsed.conversationNotes)
          ? existing.conversationNotes
          : `${existing.conversationNotes}\n\n${parsed.conversationNotes}`
        : parsed.conversationNotes ?? existing.conversationNotes;

    const updated = await prisma.companyLead.update({
      where: { id: existing.id },
      data: {
        status: parsed.status,
        emailSubject: parsed.emailSubject ?? existing.emailSubject,
        emailDraft: parsed.emailDraft ?? existing.emailDraft,
        conversationNotes: mergedNotes,
        sentAt:
          parsed.status === "SENT" && !existing.sentAt
            ? new Date()
            : existing.sentAt,
        nextFollowUpAt: nextFollowUp ?? existing.nextFollowUpAt,
      },
    });

    return {
      ok: true,
      summary: `${updated.companyName} -> ${updated.status}`,
      data: {
        id: updated.id,
        companyName: updated.companyName,
        tier: updated.tier,
        status: updated.status,
        hasEmailDraft: Boolean(updated.emailDraft),
      },
      mutatedLeads: true,
      mutatedMemory: false,
    };
  },

  async saveMemoryFact(rawArgs) {
    const parsed = upsertMemoryFactSchema.parse(rawArgs);
    const resolvedKey =
      parsed.key ?? slugifyMemoryKey(parsed.title, parsed.category);

    const fact = await prisma.memoryFact.upsert({
      where: { key: resolvedKey },
      update: {
        category: parsed.category,
        title: parsed.title,
        content: parsed.content,
        importance: parsed.importance,
        isActive: true,
        source: "CHAT",
      },
      create: {
        key: resolvedKey,
        category: parsed.category,
        title: parsed.title,
        content: parsed.content,
        importance: parsed.importance,
        isActive: true,
        source: "CHAT",
      },
    });

    return {
      ok: true,
      summary: `Memoria guardada: ${fact.title} [${fact.category}]`,
      data: {
        id: fact.id,
        key: fact.key,
        category: fact.category,
        title: fact.title,
        importance: fact.importance,
      },
      mutatedLeads: false,
      mutatedMemory: true,
    };
  },

  async listLeadsSummary(rawArgs) {
    const parsed = listLeadsArgsSchema.parse(rawArgs);
    const [summary, filteredLeads] = await Promise.all([
      getLeadsSummary(),
      listLeads({
        tier: parsed.tier as LeadTier | undefined,
        status: parsed.status as LeadStatus | undefined,
      }),
    ]);

    return {
      ok: true,
      summary: `Consultados ${filteredLeads.length} leads (total ${summary.total})`,
      data: {
        metrics: summary,
        leads: filteredLeads.slice(0, 25).map((l) => ({
          id: l.id,
          companyName: l.companyName,
          contactName: l.contactName,
          contactRole: l.contactRole,
          email: l.email,
          tier: l.tier,
          status: l.status,
          techStack: l.techStack,
          hasEmailDraft: Boolean(l.emailDraft),
        })),
      },
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },

  async syncGmailFollowUps(rawArgs) {
    const parsed = syncGmailToolSchema.parse(rawArgs);
    let targetLeadId = parsed.leadId;

    if (!targetLeadId && parsed.companyName) {
      const found = await findLeadByIdOrCompanyName(undefined, parsed.companyName);
      if (!found) {
        return {
          ok: false,
          summary: `No se encontró "${parsed.companyName}"`,
          error: `No existe ninguna empresa llamada "${parsed.companyName}" en el Tracker.`,
          mutatedLeads: false,
          mutatedMemory: false,
        };
      }
      targetLeadId = found.id;
    }

    const result = await syncGmailThreadsForLeads(targetLeadId);
    return {
      ok: true,
      summary: `Gmail sincronizado: ${result.syncedLeads} hilos, ${result.repliesDetected} respuestas`,
      data: result,
      mutatedLeads: result.updatedLeadIds.length > 0,
      mutatedMemory: false,
    };
  },

  async manageProjectTask(rawArgs) {
    const parsed = manageProjectTaskToolSchema.parse(rawArgs);

    if (parsed.action === "list") {
      const tasks = await prisma.projectTask.findMany({
        orderBy: [{ status: "asc" }, { priority: "asc" }, { createdAt: "asc" }],
      });
      return {
        ok: true,
        summary: `Consultadas ${tasks.length} tareas del proyecto`,
        data: tasks.slice(0, 30).map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          category: t.category,
          dueDate: t.dueDate,
        })),
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    if (parsed.action === "create") {
      if (!parsed.title) {
        return {
          ok: false,
          summary: "Falta el título de la tarea",
          error: "Debes proporcionar title para crear una tarea.",
          mutatedLeads: false,
          mutatedMemory: false,
        };
      }
      const nextStatus = parsed.status ?? "TODO";
      const created = await prisma.projectTask.create({
        data: {
          title: parsed.title,
          description: parsed.description ?? null,
          priority: parsed.priority ?? "MEDIUM",
          status: nextStatus,
          category: parsed.category ?? "GENERAL",
          dueDate: parsed.dueDate ?? null,
          completedAt: nextStatus === "DONE" ? new Date() : null,
        },
      });
      return {
        ok: true,
        summary: `Tarea creada: ${created.title} [${created.priority}]`,
        data: created,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedTasks: true,
      };
    }

    const existing = parsed.taskId
      ? await prisma.projectTask.findUnique({ where: { id: parsed.taskId } })
      : parsed.title
      ? await prisma.projectTask.findFirst({
          where: {
            title: { contains: parsed.title, mode: "insensitive" },
          },
        })
      : null;

    if (!existing) {
      return {
        ok: false,
        summary: `No se encontró la tarea "${parsed.title || parsed.taskId || ""}"`,
        error: "Indica un taskId válido o parte del título existente.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const nextCompletedAt =
      parsed.status === undefined
        ? undefined
        : parsed.status === "DONE"
        ? existing.completedAt ?? new Date()
        : null;

    const updated = await prisma.projectTask.update({
      where: { id: existing.id },
      data: {
        ...(parsed.title && parsed.taskId ? { title: parsed.title } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description }
          : {}),
        ...(parsed.priority !== undefined ? { priority: parsed.priority } : {}),
        ...(parsed.status !== undefined
          ? { status: parsed.status, completedAt: nextCompletedAt }
          : {}),
        ...(parsed.category !== undefined ? { category: parsed.category } : {}),
        ...(parsed.dueDate !== undefined ? { dueDate: parsed.dueDate } : {}),
      },
    });

    return {
      ok: true,
      summary: `Tarea actualizada: ${updated.title} -> ${updated.status}`,
      data: updated,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedTasks: true,
    };
  },

  async createHabit(rawArgs) {
    const parsed = createHabitToolSchema.parse(rawArgs);
    const habit = await prisma.habit.create({
      data: {
        title: parsed.title,
        description: parsed.description ?? null,
        category: parsed.category ?? "GENERAL",
        icon: parsed.icon ?? "⭐",
        xpReward: parsed.xpReward ?? 15,
        color: "#8b5cf6",
      },
    });
    return {
      ok: true,
      summary: `Hábito creado: ${habit.icon} ${habit.title}`,
      data: habit,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedHabits: true,
    };
  },

  async createCalendarEvent(rawArgs) {
    const parsed = createCalendarEventToolSchema.parse(rawArgs);
    const event = await prisma.calendarEvent.create({
      data: {
        title: parsed.title,
        date: parsed.date,
        startTime: parsed.startTime ?? null,
        endTime: parsed.endTime ?? null,
        category: parsed.category ?? "PERSONAL",
        description: parsed.description ?? null,
        color: "#a855f7",
      },
    });
    return {
      ok: true,
      summary: `Evento agendado: ${event.title} (${event.date})`,
      data: event,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedEvents: true,
    };
  },

  async saveMindDrop(rawArgs) {
    const parsed = saveMindDropToolSchema.parse(rawArgs);
    const structured: StructuredMindResult = {
      refinedTitle: parsed.refinedTitle || parsed.rawInput.slice(0, 60),
      enhancedSummary: parsed.rawInput,
      actionSteps:
        parsed.actionSteps && parsed.actionSteps.length > 0
          ? parsed.actionSteps
          : ["Definir siguiente acción concreta y priorizar en ChroN0V4."],
      suggestedType: parsed.suggestedType ?? "NOTE",
      category: parsed.category ?? "General",
      reflectionPrompt: "¿Qué impacto tiene esta idea esta semana?",
    };

    const drop = await prisma.mindDrop.create({
      data: {
        rawInput: parsed.rawInput,
        structured: JSON.stringify(structured),
        category: structured.category,
        status: "INBOX",
      },
    });

    return {
      ok: true,
      summary: `Idea guardada en Drop Mind: ${structured.refinedTitle}`,
      data: drop,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedDrops: true,
    };
  },

  async upsertCompanyProfile(rawArgs) {
    const companyId = typeof rawArgs.companyId === "string" ? rawArgs.companyId : undefined;
    const name = typeof rawArgs.name === "string" ? rawArgs.name.trim() : "";
    if (!name) {
      return {
        ok: false,
        summary: "Falta el nombre de la empresa",
        error: "Debes indicar name para crear o actualizar la empresa.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const existing = await findCompanyByIdOrName(companyId, name);
    if (existing) {
      const updated = await updateCompany(existing.id, {
        name,
        ...(typeof rawArgs.sector === "string" ? { sector: rawArgs.sector } : {}),
        ...(typeof rawArgs.websiteUrl === "string" ? { websiteUrl: rawArgs.websiteUrl } : {}),
        ...(typeof rawArgs.portalUrl === "string" ? { portalUrl: rawArgs.portalUrl } : {}),
        ...(typeof rawArgs.sourceEvent === "string" ? { sourceEvent: rawArgs.sourceEvent } : {}),
        ...(typeof rawArgs.tier === "string" ? { tier: rawArgs.tier as LeadTier } : {}),
        ...(typeof rawArgs.status === "string" ? { status: rawArgs.status as LeadStatus } : {}),
        ...(typeof rawArgs.techStack === "string" ? { techStack: rawArgs.techStack } : {}),
        ...(typeof rawArgs.generalSummary === "string"
          ? { generalSummary: rawArgs.generalSummary }
          : {}),
        ...(typeof rawArgs.nextFollowUpAt === "string"
          ? { nextFollowUpAt: rawArgs.nextFollowUpAt }
          : {}),
      });
      return {
        ok: true,
        summary: `Empresa actualizada: ${updated.name} (${updated.status})`,
        data: { id: updated.id, name: updated.name, status: updated.status },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedCompanies: true,
      };
    }

    const created = await createCompanyWithInitialData({
      name,
      sector: typeof rawArgs.sector === "string" ? rawArgs.sector : undefined,
      websiteUrl: typeof rawArgs.websiteUrl === "string" ? rawArgs.websiteUrl : undefined,
      portalUrl: typeof rawArgs.portalUrl === "string" ? rawArgs.portalUrl : undefined,
      sourceEvent: typeof rawArgs.sourceEvent === "string" ? rawArgs.sourceEvent : undefined,
      tier: typeof rawArgs.tier === "string" ? (rawArgs.tier as LeadTier) : "TIER_2",
      status: typeof rawArgs.status === "string" ? (rawArgs.status as LeadStatus) : "PENDING",
      techStack: typeof rawArgs.techStack === "string" ? rawArgs.techStack : undefined,
      generalSummary:
        typeof rawArgs.generalSummary === "string" ? rawArgs.generalSummary : undefined,
      nextFollowUpAt:
        typeof rawArgs.nextFollowUpAt === "string" ? rawArgs.nextFollowUpAt : undefined,
    });

    return {
      ok: true,
      summary: `Empresa creada: ${created.name}`,
      data: { id: created.id, name: created.name, status: created.status },
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedCompanies: true,
    };
  },

  async upsertCompanyContact(rawArgs) {
    const company = await findCompanyByIdOrName(
      typeof rawArgs.companyId === "string" ? rawArgs.companyId : undefined,
      typeof rawArgs.companyName === "string" ? rawArgs.companyName : undefined
    );
    if (!company) {
      return {
        ok: false,
        summary: "Empresa no encontrada",
        error: "Indica un companyId o companyName válido antes de añadir contactos.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const contactName = typeof rawArgs.name === "string" ? rawArgs.name.trim() : "";
    const emailArg = typeof rawArgs.email === "string" ? rawArgs.email.trim() : undefined;
    const explicitId =
      typeof rawArgs.contactId === "string" ? rawArgs.contactId.trim() : undefined;

    const matchedExisting = explicitId
      ? company.contacts.find((c) => c.id === explicitId)
      : company.contacts.find(
          (c) =>
            (emailArg && c.email?.toLowerCase() === emailArg.toLowerCase()) ||
            c.name.toLowerCase() === contactName.toLowerCase()
        );

    if (matchedExisting) {
      const updated = await updateContact(company.id, {
        id: matchedExisting.id,
        name: contactName || matchedExisting.name,
        ...(typeof rawArgs.role === "string" ? { role: rawArgs.role } : {}),
        ...(emailArg ? { email: emailArg } : {}),
        ...(typeof rawArgs.phone === "string" ? { phone: rawArgs.phone } : {}),
        ...(typeof rawArgs.linkedinUrl === "string"
          ? { linkedinUrl: rawArgs.linkedinUrl }
          : {}),
        ...(typeof rawArgs.isPrimary === "boolean"
          ? { isPrimary: rawArgs.isPrimary }
          : {}),
        ...(typeof rawArgs.notes === "string" ? { notes: rawArgs.notes } : {}),
      });
      return {
        ok: true,
        summary: `Contacto actualizado en ${company.name}: ${updated.name}`,
        data: updated,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedCompanies: true,
      };
    }

    const created = await createContact(company.id, {
      name: contactName,
      role: typeof rawArgs.role === "string" ? rawArgs.role : undefined,
      email: emailArg,
      phone: typeof rawArgs.phone === "string" ? rawArgs.phone : undefined,
      linkedinUrl:
        typeof rawArgs.linkedinUrl === "string" ? rawArgs.linkedinUrl : undefined,
      isPrimary: typeof rawArgs.isPrimary === "boolean" ? rawArgs.isPrimary : false,
      notes: typeof rawArgs.notes === "string" ? rawArgs.notes : undefined,
    });

    return {
      ok: true,
      summary: `Contacto añadido a ${company.name}: ${created.name}`,
      data: created,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedCompanies: true,
    };
  },

  async saveCompanyEmailDraft(rawArgs) {
    const company = await findCompanyByIdOrName(
      typeof rawArgs.companyId === "string" ? rawArgs.companyId : undefined,
      typeof rawArgs.companyName === "string" ? rawArgs.companyName : undefined
    );
    if (!company) {
      return {
        ok: false,
        summary: "Empresa no encontrada para guardar borrador",
        error: "Debes indicar companyId o companyName de una empresa existente.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const toEmailArg =
      typeof rawArgs.toEmail === "string" ? rawArgs.toEmail.trim() : undefined;
    let contactIdArg =
      typeof rawArgs.contactId === "string" ? rawArgs.contactId.trim() : undefined;

    if (!contactIdArg && toEmailArg) {
      contactIdArg = company.contacts.find(
        (c) => c.email?.toLowerCase() === toEmailArg.toLowerCase()
      )?.id;
    }
    if (!contactIdArg && !toEmailArg) {
      const primary =
        company.contacts.find((c) => c.isPrimary) ?? company.contacts[0];
      contactIdArg = primary?.id;
    }

    const draft = await persistCompanyEmailDraft(company.id, {
      id: typeof rawArgs.draftId === "string" ? rawArgs.draftId : undefined,
      contactId: contactIdArg ?? null,
      toEmail: toEmailArg ?? null,
      subject: String(rawArgs.subject ?? "").trim(),
      body: String(rawArgs.body ?? "").trim(),
    });

    return {
      ok: true,
      summary: `Borrador guardado para ${company.name} (${draft.toEmail || "sin destinatario"})`,
      data: {
        emailId: draft.id,
        companyId: company.id,
        toEmail: draft.toEmail,
        subject: draft.subject,
        direction: draft.direction,
      },
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedCompanies: true,
    };
  },

  async addCompanyContextNode(rawArgs) {
    const company = await findCompanyByIdOrName(
      typeof rawArgs.companyId === "string" ? rawArgs.companyId : undefined,
      typeof rawArgs.companyName === "string" ? rawArgs.companyName : undefined
    );
    if (!company) {
      return {
        ok: false,
        summary: "Empresa no encontrada para añadir nodo temporal",
        error: "Indica companyId o companyName válido.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const parsedType = contextNodeTypeSchema.safeParse(rawArgs.nodeType);
    const node = await createContextNode(company.id, {
      parentId:
        typeof rawArgs.parentId === "string" ? rawArgs.parentId.trim() : null,
      occurredAt:
        typeof rawArgs.occurredAt === "string" ? rawArgs.occurredAt : undefined,
      nodeType: parsedType.success ? parsedType.data : "AI_SUMMARY",
      title: String(rawArgs.title ?? "").trim(),
      description: String(rawArgs.description ?? "").trim(),
      source: "AI",
    });

    return {
      ok: true,
      summary: `Nodo añadido al árbol temporal de ${company.name}: ${node.title}`,
      data: node,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedCompanies: true,
    };
  },

  async syncCompanyGmailHistory(rawArgs) {
    let targetId =
      typeof rawArgs.companyId === "string" ? rawArgs.companyId.trim() : undefined;

    if (!targetId && typeof rawArgs.companyName === "string") {
      const found = await findCompanyByIdOrName(undefined, rawArgs.companyName);
      if (!found) {
        return {
          ok: false,
          summary: `Empresa "${rawArgs.companyName}" no encontrada`,
          error: "No se encontró esa empresa en la tabla Company.",
          mutatedLeads: false,
          mutatedMemory: false,
        };
      }
      targetId = found.id;
    }

    const result = await syncGmailThreadsForCompanies(targetId);
    return {
      ok: true,
      summary: `Gmail empresas: ${result.syncedCompanies} revisadas, ${result.newMessagesLogged} correos nuevos`,
      data: result,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedCompanies: result.newMessagesLogged > 0,
    };
  },

  async searchWeb(rawArgs, context) {
    if (context?.webSearchEnabled === false) {
      return {
        ok: false,
        summary: "Búsqueda web desactivada en este chat",
        error:
          "El interruptor Web está en OFF para esta conversación. Pide a Yoider activarlo en el compositor si necesita buscar en Internet.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const query = typeof rawArgs.query === "string" ? rawArgs.query.trim() : "";
    if (!query) {
      return {
        ok: false,
        summary: "Consulta vacía",
        error: "Debes indicar query para buscar en la web.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const focus = typeof rawArgs.focus === "string" ? rawArgs.focus : undefined;
    const result = await runGroundedWebSearch(query, focus);

    return {
      ok: true,
      summary: `Búsqueda web: ${result.citations.length} fuente(s) para "${query.slice(0, 40)}"`,
      data: {
        query: result.query,
        answer: result.answer,
        searchQueriesUsed: result.searchQueriesUsed,
        citations: result.citations,
      },
      citations: result.citations,
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },

  async saveWebSource(rawArgs, context) {
    const url = typeof rawArgs.url === "string" ? rawArgs.url.trim() : "";
    if (!url) {
      return {
        ok: false,
        summary: "Falta URL de fuente",
        error: "Debes proporcionar url para guardar la fuente.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const companyId =
      typeof rawArgs.companyId === "string"
        ? rawArgs.companyId.trim()
        : context?.companyId ?? null;
    const clientId =
      typeof rawArgs.clientId === "string"
        ? rawArgs.clientId.trim()
        : context?.clientId ?? null;

    const saved = await upsertWebSource({
      url,
      title: typeof rawArgs.title === "string" ? rawArgs.title : undefined,
      summary: typeof rawArgs.summary === "string" ? rawArgs.summary : undefined,
      excerpt: typeof rawArgs.excerpt === "string" ? rawArgs.excerpt : undefined,
      tags: typeof rawArgs.tags === "string" ? rawArgs.tags : undefined,
      sourceQuery:
        typeof rawArgs.sourceQuery === "string" ? rawArgs.sourceQuery : undefined,
      createdBy: "AI",
      sessionId: context?.sessionId ?? null,
      companyId,
      clientId,
      contextNodeId:
        typeof rawArgs.contextNodeId === "string"
          ? rawArgs.contextNodeId.trim()
          : null,
    });

    return {
      ok: true,
      summary: `Fuente guardada: ${saved.title}`,
      data: {
        id: saved.id,
        url: saved.url,
        title: saved.title,
        domain: saved.domain,
        companyId: saved.companyId,
        clientId: saved.clientId,
      },
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedSources: true,
    };
  },

  async linkWebSources(rawArgs) {
    const fromSourceId =
      typeof rawArgs.fromSourceId === "string" ? rawArgs.fromSourceId.trim() : "";
    const toSourceId =
      typeof rawArgs.toSourceId === "string" ? rawArgs.toSourceId.trim() : "";
    const parsedRel = sourceRelationTypeSchema.safeParse(rawArgs.relationType);

    if (!fromSourceId || !toSourceId) {
      return {
        ok: false,
        summary: "Faltan IDs de fuentes",
        error: "Indica fromSourceId y toSourceId para relacionar fuentes.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const relation = await persistLinkWebSources({
      fromSourceId,
      toSourceId,
      relationType: parsedRel.success ? parsedRel.data : "RELATED",
      note: typeof rawArgs.note === "string" ? rawArgs.note : undefined,
    });

    return {
      ok: true,
      summary: `Fuentes enlazadas (${relation.relationType})`,
      data: relation,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedSources: true,
    };
  },

  async searchSavedSources(rawArgs, context) {
    const q = typeof rawArgs.query === "string" ? rawArgs.query : undefined;
    const companyId =
      typeof rawArgs.companyId === "string" ? rawArgs.companyId : undefined;
    const clientId =
      typeof rawArgs.clientId === "string"
        ? rawArgs.clientId
        : context?.clientId ?? undefined;
    const tag = typeof rawArgs.tag === "string" ? rawArgs.tag : undefined;

    const sources = await listWebSources({ q, companyId, clientId, tag });
    return {
      ok: true,
      summary: `${sources.length} fuente(s) guardada(s) encontradas`,
      data: sources.slice(0, 15).map((s) => ({
        id: s.id,
        title: s.title,
        url: s.url,
        domain: s.domain,
        summary: s.summary,
        tags: s.tags,
        company: s.company?.name ?? null,
        client: s.client?.name ?? null,
        outgoingLinks: s.outgoingLinks.map((l) => ({
          type: l.relationType,
          targetTitle: l.toSource.title,
          targetId: l.toSource.id,
        })),
        incomingLinks: s.incomingLinks.map((l) => ({
          type: l.relationType,
          sourceTitle: l.fromSource.title,
          sourceId: l.fromSource.id,
        })),
      })),
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },

  async upsertClient(rawArgs, context) {
    const explicitId =
      typeof rawArgs.clientId === "string" && rawArgs.clientId.trim()
        ? rawArgs.clientId.trim()
        : context?.clientId ?? undefined;
    const name = typeof rawArgs.name === "string" ? rawArgs.name.trim() : "";

    const existing =
      (explicitId ? await findClientByIdOrName(explicitId) : null) ||
      (name ? await findClientByIdOrName(name) : null);

    if (existing) {
      const updated = await updateClient(existing.id, {
        ...(name ? { name } : {}),
        ...(typeof rawArgs.businessType === "string" ? { businessType: rawArgs.businessType } : {}),
        ...(typeof rawArgs.status === "string" ? { status: rawArgs.status as ClientStatus } : {}),
        ...(typeof rawArgs.contactName === "string" ? { contactName: rawArgs.contactName } : {}),
        ...(typeof rawArgs.contactRole === "string" ? { contactRole: rawArgs.contactRole } : {}),
        ...(typeof rawArgs.whatsapp === "string" ? { whatsapp: rawArgs.whatsapp } : {}),
        ...(typeof rawArgs.email === "string" ? { email: rawArgs.email } : {}),
        ...(typeof rawArgs.instagramUrl === "string" ? { instagramUrl: rawArgs.instagramUrl } : {}),
        ...(typeof rawArgs.websiteDemoUrl === "string" ? { websiteDemoUrl: rawArgs.websiteDemoUrl } : {}),
        ...(typeof rawArgs.websiteProdUrl === "string" ? { websiteProdUrl: rawArgs.websiteProdUrl } : {}),
        ...(typeof rawArgs.googleMapsUrl === "string" ? { googleMapsUrl: rawArgs.googleMapsUrl } : {}),
        ...(typeof rawArgs.monthlyFeeEur === "number" ? { monthlyFeeEur: rawArgs.monthlyFeeEur } : {}),
        ...(typeof rawArgs.nextBillingDate === "string" ? { nextBillingDate: rawArgs.nextBillingDate } : {}),
        ...(typeof rawArgs.trialEndsAt === "string" ? { trialEndsAt: rawArgs.trialEndsAt } : {}),
        ...(typeof rawArgs.generalSummary === "string" ? { generalSummary: rawArgs.generalSummary } : {}),
        ...(typeof rawArgs.accessNotes === "string" ? { accessNotes: rawArgs.accessNotes } : {}),
      });
      return {
        ok: true,
        summary: `Cliente actualizado: ${updated.name} (${updated.status})`,
        data: { id: updated.id, name: updated.name, status: updated.status, monthlyFeeEur: updated.monthlyFeeEur },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedClients: true,
      };
    }

    if (!name) {
      return {
        ok: false,
        summary: "Falta nombre del cliente",
        error: "Debes indicar el nombre comercial del cliente para crearlo.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const created = await createClientWithInitialData({
      name,
      businessType: typeof rawArgs.businessType === "string" ? rawArgs.businessType : undefined,
      status: typeof rawArgs.status === "string" ? (rawArgs.status as ClientStatus) : "PROSPECT",
      contactName: typeof rawArgs.contactName === "string" ? rawArgs.contactName : undefined,
      contactRole: typeof rawArgs.contactRole === "string" ? rawArgs.contactRole : undefined,
      whatsapp: typeof rawArgs.whatsapp === "string" ? rawArgs.whatsapp : undefined,
      email: typeof rawArgs.email === "string" ? rawArgs.email : undefined,
      instagramUrl: typeof rawArgs.instagramUrl === "string" ? rawArgs.instagramUrl : undefined,
      websiteDemoUrl: typeof rawArgs.websiteDemoUrl === "string" ? rawArgs.websiteDemoUrl : undefined,
      websiteProdUrl: typeof rawArgs.websiteProdUrl === "string" ? rawArgs.websiteProdUrl : undefined,
      googleMapsUrl: typeof rawArgs.googleMapsUrl === "string" ? rawArgs.googleMapsUrl : undefined,
      monthlyFeeEur: typeof rawArgs.monthlyFeeEur === "number" ? rawArgs.monthlyFeeEur : 0,
      nextBillingDate: typeof rawArgs.nextBillingDate === "string" ? rawArgs.nextBillingDate : undefined,
      trialEndsAt: typeof rawArgs.trialEndsAt === "string" ? rawArgs.trialEndsAt : undefined,
      generalSummary: typeof rawArgs.generalSummary === "string" ? rawArgs.generalSummary : undefined,
      accessNotes: typeof rawArgs.accessNotes === "string" ? rawArgs.accessNotes : undefined,
    });

    return {
      ok: true,
      summary: `Cliente creado: ${created.name} (${created.status})`,
      data: { id: created.id, name: created.name, status: created.status },
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedClients: true,
    };
  },

  async saveClientProposal(rawArgs, context) {
    const clientRef =
      (typeof rawArgs.clientId === "string" && rawArgs.clientId.trim()) ||
      (typeof rawArgs.clientName === "string" && rawArgs.clientName.trim()) ||
      context?.clientId ||
      "";
    const client = clientRef ? await findClientByIdOrName(clientRef) : null;
    if (!client) {
      return {
        ok: false,
        summary: "Cliente no encontrado",
        error: "Indica un clientId o clientName válido antes de guardar una propuesta.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const plansArray: ClientPlanOption[] | undefined = Array.isArray(rawArgs.plans)
      ? rawArgs.plans
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
          .map((p) => ({
            name: typeof p.name === "string" ? p.name : "Plan",
            priceEur: typeof p.priceEur === "number" ? p.priceEur : Number(p.priceEur) || 0,
            billingCycle: p.billingCycle === "ONE_TIME" ? "ONE_TIME" : "MONTHLY",
            recommended: Boolean(p.recommended),
            features: Array.isArray(p.features)
              ? p.features.filter((f): f is string => typeof f === "string")
              : [],
          }))
      : undefined;

    const proposalId =
      typeof rawArgs.proposalId === "string" && rawArgs.proposalId.trim()
        ? rawArgs.proposalId.trim()
        : undefined;

    if (proposalId) {
      const updated = await updateClientProposal(client.id, {
        id: proposalId,
        ...(typeof rawArgs.title === "string" ? { title: rawArgs.title } : {}),
        ...(typeof rawArgs.status === "string" ? { status: rawArgs.status as ProposalStatus } : {}),
        ...(typeof rawArgs.trialSummary === "string" ? { trialSummary: rawArgs.trialSummary } : {}),
        ...(typeof rawArgs.webSetupSummary === "string" ? { webSetupSummary: rawArgs.webSetupSummary } : {}),
        ...(plansArray ? { plans: plansArray } : {}),
        ...(typeof rawArgs.whatsappMessage === "string" ? { whatsappMessage: rawArgs.whatsappMessage } : {}),
        ...(typeof rawArgs.notes === "string" ? { notes: rawArgs.notes } : {}),
        ...(typeof rawArgs.validUntil === "string" ? { validUntil: rawArgs.validUntil } : {}),
      });
      return {
        ok: true,
        summary: `Propuesta v${updated.version} actualizada para ${client.name}`,
        data: { id: updated.id, version: updated.version, title: updated.title, status: updated.status },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedClients: true,
      };
    }

    const title =
      typeof rawArgs.title === "string" && rawArgs.title.trim()
        ? rawArgs.title.trim()
        : `Propuesta comercial — ${client.name}`;

    const created = await createClientProposal(client.id, {
      title,
      status: typeof rawArgs.status === "string" ? (rawArgs.status as ProposalStatus) : "DRAFT",
      trialSummary: typeof rawArgs.trialSummary === "string" ? rawArgs.trialSummary : undefined,
      webSetupSummary: typeof rawArgs.webSetupSummary === "string" ? rawArgs.webSetupSummary : undefined,
      plans: plansArray ?? [],
      whatsappMessage: typeof rawArgs.whatsappMessage === "string" ? rawArgs.whatsappMessage : undefined,
      notes: typeof rawArgs.notes === "string" ? rawArgs.notes : undefined,
      validUntil: typeof rawArgs.validUntil === "string" ? rawArgs.validUntil : undefined,
    });

    return {
      ok: true,
      summary: `Propuesta v${created.version} guardada para ${client.name}`,
      data: { id: created.id, version: created.version, title: created.title, status: created.status },
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedClients: true,
    };
  },

  async manageClientDeliverable(rawArgs, context) {
    const clientRef =
      (typeof rawArgs.clientId === "string" && rawArgs.clientId.trim()) ||
      (typeof rawArgs.clientName === "string" && rawArgs.clientName.trim()) ||
      context?.clientId ||
      "";
    const client = clientRef ? await findClientByIdOrName(clientRef) : null;
    if (!client) {
      return {
        ok: false,
        summary: "Cliente no encontrado",
        error: "Indica clientId o clientName válido para gestionar entregables.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const action = rawArgs.action === "update" ? "update" : "create";
    const deliverableId =
      typeof rawArgs.deliverableId === "string" ? rawArgs.deliverableId.trim() : "";

    if (action === "update" && deliverableId) {
      const updated = await updateClientDeliverable(client.id, {
        id: deliverableId,
        ...(typeof rawArgs.title === "string" ? { title: rawArgs.title } : {}),
        ...(typeof rawArgs.category === "string"
          ? { category: rawArgs.category as DeliverableCategory }
          : {}),
        ...(typeof rawArgs.status === "string"
          ? { status: rawArgs.status as DeliverableStatus }
          : {}),
        ...(typeof rawArgs.dueDate === "string" ? { dueDate: rawArgs.dueDate } : {}),
        ...(typeof rawArgs.notes === "string" ? { notes: rawArgs.notes } : {}),
        ...(typeof rawArgs.assetUrl === "string" ? { assetUrl: rawArgs.assetUrl } : {}),
      });
      return {
        ok: true,
        summary: `Entregable actualizado (${updated.status}): ${updated.title}`,
        data: updated,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedClients: true,
      };
    }

    const title = typeof rawArgs.title === "string" ? rawArgs.title.trim() : "";
    if (!title) {
      return {
        ok: false,
        summary: "Falta título de entregable",
        error: "Debes indicar el título del entregable a crear.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const created = await createClientDeliverable(client.id, {
      title,
      category:
        typeof rawArgs.category === "string"
          ? (rawArgs.category as DeliverableCategory)
          : "OTHER",
      status:
        typeof rawArgs.status === "string"
          ? (rawArgs.status as DeliverableStatus)
          : "TODO",
      dueDate: typeof rawArgs.dueDate === "string" ? rawArgs.dueDate : undefined,
      notes: typeof rawArgs.notes === "string" ? rawArgs.notes : undefined,
      assetUrl: typeof rawArgs.assetUrl === "string" ? rawArgs.assetUrl : undefined,
    });

    return {
      ok: true,
      summary: `Entregable añadido a ${client.name}: ${created.title}`,
      data: created,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedClients: true,
    };
  },

  async logClientPayment(rawArgs, context) {
    const clientRef =
      (typeof rawArgs.clientId === "string" && rawArgs.clientId.trim()) ||
      (typeof rawArgs.clientName === "string" && rawArgs.clientName.trim()) ||
      context?.clientId ||
      "";
    const client = clientRef ? await findClientByIdOrName(clientRef) : null;
    if (!client) {
      return {
        ok: false,
        summary: "Cliente no encontrado",
        error: "Indica clientId o clientName válido para registrar cobros.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const action = rawArgs.action === "update" ? "update" : "create";
    const paymentId =
      typeof rawArgs.paymentId === "string" ? rawArgs.paymentId.trim() : "";

    if (action === "update" && paymentId) {
      const updated = await updateClientPayment(client.id, {
        id: paymentId,
        ...(typeof rawArgs.concept === "string" ? { concept: rawArgs.concept } : {}),
        ...(typeof rawArgs.amountEur === "number" ? { amountEur: rawArgs.amountEur } : {}),
        ...(typeof rawArgs.status === "string" ? { status: rawArgs.status as PaymentStatus } : {}),
        ...(typeof rawArgs.dueDate === "string" ? { dueDate: rawArgs.dueDate } : {}),
        ...(typeof rawArgs.paidAt === "string" ? { paidAt: rawArgs.paidAt } : {}),
        ...(typeof rawArgs.method === "string" ? { method: rawArgs.method } : {}),
        ...(typeof rawArgs.notes === "string" ? { notes: rawArgs.notes } : {}),
      });
      return {
        ok: true,
        summary: `Cobro actualizado (${updated.status}): ${updated.concept} · ${updated.amountEur} €`,
        data: updated,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedClients: true,
      };
    }

    const concept =
      typeof rawArgs.concept === "string" && rawArgs.concept.trim()
        ? rawArgs.concept.trim()
        : `Mensualidad ${client.name}`;
    const amountEur =
      typeof rawArgs.amountEur === "number"
        ? rawArgs.amountEur
        : Number(rawArgs.amountEur) || client.monthlyFeeEur || 0;

    const created = await createClientPayment(client.id, {
      concept,
      amountEur,
      status: typeof rawArgs.status === "string" ? (rawArgs.status as PaymentStatus) : "PENDING",
      dueDate: typeof rawArgs.dueDate === "string" ? rawArgs.dueDate : undefined,
      paidAt: typeof rawArgs.paidAt === "string" ? rawArgs.paidAt : undefined,
      method: typeof rawArgs.method === "string" ? rawArgs.method : undefined,
      notes: typeof rawArgs.notes === "string" ? rawArgs.notes : undefined,
    });

    return {
      ok: true,
      summary: `Cobro registrado en ${client.name}: ${created.concept} (${created.amountEur} € · ${created.status})`,
      data: created,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedClients: true,
    };
  },

  async addClientTimelineNode(rawArgs, context) {
    const clientRef =
      (typeof rawArgs.clientId === "string" && rawArgs.clientId.trim()) ||
      (typeof rawArgs.clientName === "string" && rawArgs.clientName.trim()) ||
      context?.clientId ||
      "";
    const client = clientRef ? await findClientByIdOrName(clientRef) : null;
    if (!client) {
      return {
        ok: false,
        summary: "Cliente no encontrado",
        error: "Indica clientId o clientName válido para añadir un nodo al árbol.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    const parsedType = contextNodeTypeSchema.safeParse(rawArgs.nodeType);
    const title =
      typeof rawArgs.title === "string" ? rawArgs.title.trim() : "Actualización";
    const description =
      typeof rawArgs.description === "string"
        ? rawArgs.description.trim()
        : title;

    const created = await createClientTimelineNode(client.id, {
      parentId:
        typeof rawArgs.parentId === "string" && rawArgs.parentId.trim()
          ? rawArgs.parentId.trim()
          : undefined,
      occurredAt:
        typeof rawArgs.occurredAt === "string" ? rawArgs.occurredAt : undefined,
      nodeType: parsedType.success ? parsedType.data : "NOTE",
      title,
      description,
      source: "AI",
    });

    return {
      ok: true,
      summary: `Hito añadido al Árbol Temporal de ${client.name}: ${created.title}`,
      data: created,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedClients: true,
    };
  },

  async delegateToDepartment(rawArgs, context) {
    const department =
      rawArgs.department === "CAREER" || rawArgs.department === "CLIENTS"
        ? rawArgs.department
        : null;
    const instruction =
      typeof rawArgs.instruction === "string" ? rawArgs.instruction.trim() : "";
    const entityHint =
      typeof rawArgs.entityHint === "string" ? rawArgs.entityHint.trim() : undefined;

    if (!department || !instruction) {
      return {
        ok: false,
        summary: "Delegación incompleta",
        error: "Indica department ('CAREER' o 'CLIENTS') e instruction.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    if (!context?.delegationHandler) {
      return {
        ok: false,
        summary: "Delegación no disponible en este contexto",
        error: "El especialista no puede re-delegar de forma recursiva.",
        mutatedLeads: false,
        mutatedMemory: false,
      };
    }

    return context.delegationHandler({
      department,
      instruction,
      entityHint,
      parentRunId: context.parentRunId ?? null,
      sessionId: context.sessionId,
      webSearchEnabled: context.webSearchEnabled,
    });
  },

  async getDailyCloseoutDigest(rawArgs) {
    const date =
      typeof rawArgs.date === "string" && rawArgs.date.trim()
        ? rawArgs.date.trim()
        : formatLocalTodayIso();
    const digest = await buildDailyCloseoutDigest(date);
    return {
      ok: true,
      summary: `Resumen recopilado de ${digest.date}: ${digest.habits.completedCount}/${digest.habits.totalCount} hábitos, ${digest.tasks.completedTodayCount} tareas cerradas, ${digest.blocks.completedCount} bloques completados`,
      data: digest,
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },

  async saveDailyReview(rawArgs) {
    const date =
      typeof rawArgs.date === "string" && rawArgs.date.trim()
        ? rawArgs.date.trim()
        : formatLocalTodayIso();
    const saved = await upsertDailyReview({
      date,
      summary: String(rawArgs.summary ?? "").trim(),
      wins: Array.isArray(rawArgs.wins)
        ? rawArgs.wins.map((w) => String(w)).filter(Boolean)
        : undefined,
      pending: Array.isArray(rawArgs.pending)
        ? rawArgs.pending.map((p) => String(p)).filter(Boolean)
        : undefined,
      nextFocus:
        typeof rawArgs.nextFocus === "string" ? rawArgs.nextFocus.trim() : null,
      energyScore:
        typeof rawArgs.energyScore === "number" ? rawArgs.energyScore : null,
    });

    return {
      ok: true,
      summary: `Cierre del día guardado (${saved.date}): ${saved.habitsCompleted}/${saved.habitsTotal} hábitos`,
      data: saved,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedPlanner: true,
    };
  },

  async getWeeklySchedule(rawArgs) {
    const refDate =
      typeof rawArgs.date === "string" && rawArgs.date.trim()
        ? rawArgs.date.trim()
        : typeof rawArgs.weekStart === "string" && rawArgs.weekStart.trim()
        ? rawArgs.weekStart.trim()
        : formatLocalTodayIso();
    const schedule = await getWeeklySchedule(refDate);
    const pendingTasks = await prisma.projectTask.findMany({
      where: { status: { not: "DONE" } },
      orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      take: 15,
      select: {
        id: true,
        title: true,
        priority: true,
        status: true,
        category: true,
        dueDate: true,
      },
    });

    return {
      ok: true,
      summary: `Agenda semana ${schedule.weekStart}..${schedule.weekEnd}: ${schedule.metrics.blocksCount} bloques (${schedule.metrics.draftCount} DRAFT), ${schedule.metrics.eventsCount} eventos`,
      data: {
        schedule,
        pendingTasks,
      },
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },

  async proposeDayTimeBlocks(rawArgs) {
    const date =
      typeof rawArgs.date === "string" && rawArgs.date.trim()
        ? rawArgs.date.trim()
        : formatLocalTodayIso();
    const result = await proposeDayTimeBlocks({
      date,
      replaceExistingDrafts:
        typeof rawArgs.replaceExistingDrafts === "boolean"
          ? rawArgs.replaceExistingDrafts
          : true,
      blocks: Array.isArray(rawArgs.blocks) ? rawArgs.blocks : [],
    });

    return {
      ok: true,
      summary: `Borrador visual en ${result.date}: ${result.created.length} bloques DRAFT propuestos${
        result.conflicts.length > 0
          ? ` (${result.conflicts.length} conflicto(s) detectado(s))`
          : ""
      }`,
      data: result,
      mutatedLeads: false,
      mutatedMemory: false,
      mutatedPlanner: true,
    };
  },

  async manageTimeBlock(rawArgs) {
    const action = typeof rawArgs.action === "string" ? rawArgs.action : "";
    const date =
      typeof rawArgs.date === "string" && rawArgs.date.trim()
        ? rawArgs.date.trim()
        : undefined;

    if (action === "confirm_drafts") {
      const confirmed = await confirmDraftTimeBlocks({ date });
      return {
        ok: true,
        summary: `Plan confirmado: ${confirmed} borrador(es) pasaron a PLANNED`,
        data: { confirmed, date: date ?? "all" },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedPlanner: true,
      };
    }

    if (action === "discard_drafts") {
      const discarded = await discardDraftTimeBlocks({ date });
      return {
        ok: true,
        summary: `Borradores descartados: ${discarded}`,
        data: { discarded, date: date ?? "all" },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedPlanner: true,
      };
    }

    if (action === "create") {
      const block = await createTimeBlock({
        date: date ?? formatLocalTodayIso(),
        startTime: rawArgs.startTime,
        endTime: rawArgs.endTime,
        title: rawArgs.title,
        notes: rawArgs.notes,
        category: rawArgs.category ?? "PROJECT",
        status: rawArgs.status ?? "PLANNED",
        projectLabel: rawArgs.projectLabel,
        source: "AI",
        taskId: rawArgs.taskId,
        habitId: rawArgs.habitId,
        clientId: rawArgs.clientId,
        companyId: rawArgs.companyId,
      });
      return {
        ok: true,
        summary: `Bloque creado (${block.date} ${block.startTime}-${block.endTime}): ${block.title}`,
        data: block,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedPlanner: true,
      };
    }

    if (action === "update" || action === "set_status") {
      const block = await updateTimeBlock({
        id: rawArgs.id,
        date,
        startTime: rawArgs.startTime,
        endTime: rawArgs.endTime,
        title: rawArgs.title,
        notes: rawArgs.notes,
        category: rawArgs.category,
        status: rawArgs.status,
        projectLabel: rawArgs.projectLabel,
        taskId: rawArgs.taskId,
        habitId: rawArgs.habitId,
        clientId: rawArgs.clientId,
        companyId: rawArgs.companyId,
      });
      return {
        ok: true,
        summary: `Bloque actualizado (${block.status}): ${block.title}`,
        data: block,
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedPlanner: true,
      };
    }

    if (action === "delete") {
      const id = typeof rawArgs.id === "string" ? rawArgs.id.trim() : "";
      if (!id) {
        return {
          ok: false,
          summary: "Falta id para eliminar bloque",
          error: "Debes indicar id del bloque a eliminar.",
          mutatedLeads: false,
          mutatedMemory: false,
        };
      }
      await deleteTimeBlock(id);
      return {
        ok: true,
        summary: `Bloque eliminado (${id})`,
        data: { deletedId: id },
        mutatedLeads: false,
        mutatedMemory: false,
        mutatedPlanner: true,
      };
    }

    return {
      ok: false,
      summary: `Acción desconocida en manageTimeBlock: ${action}`,
      error: "Acción inválida.",
      mutatedLeads: false,
      mutatedMemory: false,
    };
  },
};

export async function executeNetworkingTool(
  name: string,
  rawArgs: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<ExecutedToolResult> {
  const handler = TOOL_HANDLERS[name];
  if (!handler) {
    return {
      ok: false,
      summary: `Tool desconocida: ${name}`,
      error: `La herramienta "${name}" no está registrada.`,
      mutatedLeads: false,
      mutatedMemory: false,
    };
  }

  try {
    return await handler(rawArgs, context);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Error inesperado ejecutando tool";
    return {
      ok: false,
      summary: `Error en ${name}`,
      error: message,
      mutatedLeads: false,
      mutatedMemory: false,
    };
  }
}
