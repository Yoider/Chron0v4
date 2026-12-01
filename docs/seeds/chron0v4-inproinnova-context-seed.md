# Contexto Base y Resumen de Conversación (Memory Seed)

> **Propósito:** Este documento actúa como **semilla de memoria inicial** para el chatbot integrado en **CHRON0V4** y como contexto de negocio para **Antigravity 2.0**. Permite continuar exactamente desde el punto actual sin perder historial ni detalles clave.

---

## 1. Perfil del Usuario (Identidad y Stack)

* **Nombre:** Yoider Murillo Salazar (*Yoi*)
* **Ubicación:** Camas (Sevilla), España (CP 41900) — Permiso de trabajo en vigor y disponibilidad inmediata.
* **Contacto:** `yodiermurillo@gmail.com` | `+34 604 30 52 21`
* **Web CV:** `https://cvyoi.n0v4.es`
* **Rol Principal:** Ingeniero de Software / Desarrollador Web Full Stack enfocado en aplicaciones web y automatización con IA.
* **Stack Tecnológico:**
  * **Backend:** C#, .NET Core, Clean Architecture, APIs RESTful, Prisma ORM.
  * **Frontend:** Next.js 16 (App Router), React, Vue.js, TypeScript (estricto), Tailwind CSS v4.
  * **Bases de Datos:** MySQL, PostgreSQL, TiDB Cloud Serverless.
  * **IA & Automatización:** Google Gemini (multimodal, OCR, visión por computador, Function Calling), WhatsApp Business Meta API, agentes y arquitectura ARMS / MCP.
* **Experiencia Técnica Previa:** Uno 27 S.A.S. (Backend .NET Core / Full Stack Vue.js + TypeScript) y Abai Group (Full Stack Vue.js + TypeScript).
* **Situación Laboral Actual:** Compaginando turnos en hostelería (*Taberna Quimera*, Camas) con búsqueda activa de empleo tech en Sevilla y desarrollo de proyectos propios.

### Ecosistema de Proyectos Personales Activos
1. **CHRON0V4:** App personal de productividad, trazabilidad y preservación de contexto (`TraceLog`, documentación Diátaxis, metas y tareas). **Repositorio destino de esta integración.**
2. **Impulsar:** SaaS B2B de regularización documental para despachos/abogados con Bot de WhatsApp + Gemini OCR multimodal y patrón *Human-in-the-loop*.
3. **Tuma_Z:** E-commerce de jardinería urbana / macetas artesanales y plataforma de contenidos/métricas desarrollada junto a su prima (desarrolladora técnica del SENA en Colombia).
4. **QU4S4RT:** Motor de automatización y arbitraje de claves digitales bajo arquitectura multiagente.

---

## 2. Cronología de la Conversación Actual (Caso InproInnova 2026)

### Origen del Contacto
* Mientras trabajaba en el restaurante de Camas, Yoider conoció a **José Manuel Serrano García**, informático de la **Diputación Provincial de Sevilla / INPRO** (Sociedad Provincial de Informática de Sevilla).
* **Datos de contacto de José Manuel:**
  * Email: `Jmserrano@dipusevilla.es` / `Serrano@dipusevilla.es`
  * Teléfono / WhatsApp: `+34 618 91 04 46`
* **Acciones previas completadas:**
  * Envío de correo inicial con enlace a su CV web (`https://cvyoi.n0v4.es`).
  * Envío de correo de seguimiento (7 de noviembre de 2026) adjuntando directamente el archivo `CV Dev Yoider Murillo Salazar.pdf`.

### Invitación y Asistencia a InproInnova 2026
* **17 de noviembre de 2026:** José Manuel invitó personalmente a Yoider (por correo y WhatsApp) a **InproInnova 2026**, la Feria de la Innovación y Nuevas Tecnologías organizada por INPRO en el **Pabellón de la Navegación (Isla de la Cartuja, Sevilla)** el **miércoles 18 de noviembre de 2026**, con más de 40 empresas tecnológicas, universidades (US, UPO) y entidades como Ontech, CTA e IECA.
* **Preparación ejecutada:**
  * Yoider cambió su turno de mañana en el bar por turno de noche para poder asistir con total disponibilidad.
  * Completó la inscripción oficial bajo la entidad `"Desarrollador Full Stack (Independiente)"`.
  * Imprimió copias físicas de su CV y coordinó llegada con José Manuel.
* **18 de noviembre de 2026 (Resultado del evento):**
  * Jornada muy intensa y productiva asistiendo como invitado junto a líderes de desarrollo, directivos e informáticos de alto nivel de distintos sectores.
  * Recopiló un volumen importante de **números de teléfono, contactos directos (incluyendo "pesos pesados" y nombres específicos de responsables de RRHH) y folletos/portales de empresas**.

---

## 3. Objetivo Inmediato y Reglas de Trabajo

* **Ventana crítica (19–20 de noviembre de 2026):** Procesar y contactar a las empresas recogidas en las primeras 24–48 horas tras la feria para maximizar el recuerdo y la tasa de respuesta.
* **Sistema de Filtrado y Priorización acordado:**
  * **Tier 1 (Pesos Pesados / Contacto Directo):** Líderes técnicos, directivos o contactos directos de RRHH con nombre y apellido. Requieren correo personalizado referenciando el encuentro en el Pabellón de la Navegación + CV adjunto.
  * **Tier 2 (Stand / Reclutamiento Activo):** Empresas con las que hubo conversación en stand o correo directo de selección. Correo adaptado a su stack + CV.
  * **Tier 3 (Portal de Empleo / Folleto):** Empresas interesantes con QR o web de empleo. Registro en portal y envío de candidatura.
* **Evolución solicitada:** En lugar de gestionar esto en un chat aislado, Yoider quiere centralizar la trazabilidad dentro de **CHRON0V4** mediante:
  1. Un módulo visual tipo **To-Do / Tracker de Empresas y Contactos**.
  2. Un **Chatbot personal conectado a Gemini con memoria persistente**, capaz de continuar esta conversación, ayudar a clasificar contactos, redactar correos y asistir en la ejecución de sus planes y proyectos personales.
