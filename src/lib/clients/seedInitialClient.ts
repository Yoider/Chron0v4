import { prisma } from "@/lib/prisma";
import type { ClientPlanOption } from "@/types";

const INITIAL_CLIENT_SEED_KEY = "lcdla-alipaperia-2026";

const INITIAL_PLANS: ClientPlanOption[] = [
  {
    name: "Plan Esencial",
    priceEur: 150,
    billingCycle: "MONTHLY",
    recommended: false,
    features: [
      "1 sesión mensual de grabación y foto en el local",
      "4 Reels al mes (1 por semana)",
      "8 fotos editadas de platos y promociones",
      "Alojamiento web, dominio propio y actualización de carta",
    ],
  },
  {
    name: "Plan Completo",
    priceEur: 220,
    billingCycle: "MONTHLY",
    recommended: true,
    features: [
      "1-2 sesiones mensuales de grabación y fotografía",
      "8 Reels al mes (2 por semana)",
      "1 vídeo promocional principal (45-60 s)",
      "12 fotos editadas de platos estrella y ambiente",
      "Alojamiento web, dominio propio, carta actualizada y optimización Google Maps",
    ],
  },
];

const INITIAL_WHATSAPP_MSG = `Hola, un gusto haber pasado por *La Casa de los Abuelos Alipapa*. Tal como quedamos, te paso el plan sencillo para potenciar *@lcdla_alipaperia* y su presencia online, quitándoles horas de trabajo a ti y a tu hija y manteniendo todo centralizado en tu *WhatsApp*.

*1. Arranque SIN RIESGO (Semana 1 GRATIS + Primera Web GRATIS)*
- Hago 1 visita corta al local (~1 h) para grabar el ambiente y sus platos estrella.
- Edito y te entrego una muestra real: *2 Reels*, *1 vídeo promocional (45–60 s)* y *6–8 fotos profesionales* de los platos.
- Te creo *gratis la primera versión de la página web* (landing page con la carta digital, fotos nuevas, ubicación y botón directo a tu WhatsApp para pedidos/reservas).
- Si al terminar la primera semana no ves resultados o no te convence cómo queda, cancelamos sin compromiso y no pagas nada.

*2. Si te gusta y seguimos adelante (elige tu plan mensual):*
_(Creación inicial de la web: 0 € GRATIS · Hosting y dominio incluidos mientras el plan esté activo)_

• *Plan Esencial — 150 €/mes:* 1 sesión/mes · 4 Reels + 8 fotos editadas + alojamiento web, dominio y cambios de carta.
• *Plan Completo — 220 €/mes (Recomendado):* 1-2 sesiones/mes · 8 Reels + 1 vídeo promocional (45–60 s) + 12 fotos editadas + web + optimización Google Maps.

_(Opcional más adelante: automatización de WhatsApp Business para enviar carta, ubicación y pedidos automáticamente)._

¿Qué día y hora de esta semana hay menos movimiento en el bar para pasarme 1 horita a sacar las primeras tomas y arrancar tu semana gratis?`;

let seedPromise: Promise<void> | null = null;

/** Idempotently seeds "La Casa de los Abuelos Alipapa" on first load if not yet created. */
export async function ensureInitialClientSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    try {
      const existing = await prisma.client.findUnique({
        where: { seedKey: INITIAL_CLIENT_SEED_KEY },
        select: { id: true },
      });
      if (existing) return;

      const now = new Date();
      const plusDays = (days: number) =>
        new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

      await prisma.client.create({
        data: {
          seedKey: INITIAL_CLIENT_SEED_KEY,
          name: "La Casa de los Abuelos Alipapa",
          businessType: "Bar / Alipapería Colombiana",
          status: "PROPOSAL_SENT",
          contactName: "Propietaria / Hija (RRSS)",
          contactRole: "Gerencia y Redes",
          instagramUrl: "https://www.instagram.com/lcdla_alipaperia/",
          monthlyFeeEur: 220,
          currency: "EUR",
          generalSummary:
            "Bar colombiano visitado en persona. Actualmente su hija gestiona las redes sin tiempo por la operativa diaria. No disponen de web propia ni posicionamiento web local. Todo el flujo de pedidos y reservas lo quieren centralizado por WhatsApp (ideal para upsell futuro de automatización WhatsApp Business). Trato ofrecido: Semana 1 GRATIS + primera creación de la landing web GRATIS (subdominio demo 0 € en prueba).",
          proposals: {
            create: {
              version: 1,
              title: "Propuesta Inicial — Contenido + Landing WhatsApp (Semana 1 Gratis)",
              status: "DRAFT",
              trialSummary:
                "Semana 1 GRATIS sin compromiso: 1 visita de grabación (~1 h) en el local + 2 Reels + 1 vídeo promocional (45-60 s) + 6-8 fotos editadas + demo funcional de landing page alojada en subdominio de prueba (0 € coste dominio).",
              webSetupSummary:
                "Primera creación de la página web GRATIS (0 €): landing rápida con carta digital, galería de platos, Google Maps y botón directo a WhatsApp para pedidos y reservas. Dominio propio y hosting incluidos mientras el plan mensual esté activo.",
              plansJson: JSON.stringify(INITIAL_PLANS),
              whatsappMessage: INITIAL_WHATSAPP_MSG,
              notes:
                "Protección de margen: no registrar dominio propio hasta aprobar la semana gratuita. Opcional fase 2: automatización de WhatsApp Business.",
              validUntil: plusDays(14),
            },
          },
          deliverables: {
            create: [
              {
                title: "Sesión corta de grabación y fotos en local (~1 h)",
                category: "VIDEO",
                status: "TODO",
                dueDate: plusDays(2),
                notes: "Acordar hora valle con menos movimiento en barra.",
              },
              {
                title: "2 Reels editados de ambiente y platos estrella",
                category: "REEL",
                status: "TODO",
                dueDate: plusDays(4),
              },
              {
                title: "1 vídeo promocional principal (45-60 s)",
                category: "VIDEO",
                status: "TODO",
                dueDate: plusDays(5),
              },
              {
                title: "6-8 fotos editadas para carta digital e Instagram",
                category: "PHOTO",
                status: "TODO",
                dueDate: plusDays(5),
              },
              {
                title: "Landing page demo (0 €) con carta y botón directo a WhatsApp",
                category: "WEB",
                status: "TODO",
                dueDate: plusDays(6),
                notes: "Publicar primero en subdominio de prueba antes de comprar dominio.",
              },
            ],
          },
          timelineNodes: {
            create: {
              occurredAt: plusDays(-1),
              nodeType: "MEETING",
              title: "Visita presencial y acuerdo de Semana 1 Gratis",
              description:
                "Contacto presencial comiendo en el bar. Se detecta necesidad de delegar redes (llevadas por su hija) y crear presencia web. Acuerdo: Semana 1 gratis + primera creación de landing page gratis centrada en carta digital y reservas/pedidos directos por WhatsApp (sin sistema web complejo de reservas), dejando abierta automatización futura.",
              source: "USER",
            },
          },
        },
      });
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}
