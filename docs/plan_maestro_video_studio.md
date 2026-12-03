# Plan Maestro: Explorador de Carpetas-Contenido + Chron_0V4 Dark-Fantasy Video Studio

## Objetivo

Construir en **Chron_0V4** un flujo completo de gestión de archivos y edición programática de vídeo (**Video-first**, inspirado en flujos modernos de edición asistida por IA tipo Remotion/HyperFrames + FFmpeg + Brandboards), manteniendo el CRM actual de Chron_0V4 intacto y aplicando una estética **Dark-Fantasy** (catedral gótica en obsidiana, piedra oscura, amatista y haces de luz magenta/violeta) exclusivamente al **Explorador de Carpetas** y al **Video Studio**.

---

## Decisiones Acordadas (`/grill-me`)

| Decisión | Elección |
| --- | --- |
| **Alcance del motor** | **Video-first** (timeline multipista para Reels/clips donde las fotos entran como capas o diapositivas) |
| **Motor de edición** | **Motor propio ligero basado en código** (Composición Declarativa / Timeline JSON + código editable en vivo + Preview HTML5/Canvas + FFmpeg en servidor Docker) |
| **Estructura de carpetas** | **Árbol real de subcarpetas en BD** (`ContentFolder` con `parentId` autorreferenciado dentro de cada carpeta del calendario, breadcrumbs, buscador y mover archivos) |
| **Navegación al editor** | Botón destacado **Editar** en la izquierda del Explorador → abre ruta dedicada a pantalla completa (`/studio/[blockId]`) |
| **Suite de herramientas v1** | **Suite Completa v1**: timeline multipista (vídeo, imágenes, texto/subtítulos, audio), cortar/recortar/velocidad, filtros/color, transiciones, `9:16` / `16:9` / `1:1`, vista **Preview / Código**, Dashboard de Brandboard por cliente, Chat IA en vivo con **Undo/Redo** y exportación MP4 a la carpeta del cliente |
| **Diseño UI (Google Stitch)** | **3 pantallas Dark-Fantasy** generadas y validadas en Stitch antes de implementar |

---

## Arquitectura del Sistema

```mermaid
flowchart LR
  A["Tablero Mensual\n(Entregables)"] -->|"Clic en carpeta"| B["Explorador Dark-Fantasy\n(ContentFolderModal)"]
  B -->|"Subcarpetas / Subir / Mover"| DB[("PostgreSQL\nContentFolder · ContentAsset\nVideoProject · ClientBrandboard")]
  B -->|"Botón Editar (izq.)"| C["Chron_0V4 Video Studio\n/studio/[blockId]"]
  C --> D["Motor Declarativo\nTimeline JSON + Código en vivo\n+ Preview HTML5/Canvas"]
  E["Copiloto IA (Derecha)\nGemini Tool-Calling"] -->|"Muta composición en vivo\n+ Undo/Redo"| D
  F["Dashboard Personalización\nBrandboard por cliente"] -->|"Aplica estilo/presets"| D
  D -->|"Exportar MP4"| G["Render API\nFFmpeg (Docker)"]
  G -->|"Guarda MP4 en /Exports"| DB
```

---

## Fase 0 — Diseño Dark-Fantasy en Google Stitch

Se creará un Design System nuevo en Stitch (`Chron_0V4 Dark-Fantasy Studio`) extrayendo los tonos de la imagen de referencia Dark-Fantasy, sin alterar el CRM actual de Chron_0V4:

| Token | Hex | Uso en Explorador y Video Studio |
| --- | --- | --- |
| `obsidian-void` | `#07050c` | Fondo principal del Studio y canvas del reproductor |
| `cathedral-stone` | `#120d1d` | Paneles laterales (árbol de carpetas, librería, herramientas, chat IA) |
| `arcane-slate` | `#1b142b` | Tarjetas de archivos, clips del timeline y tarjetas del Brandboard |
| `gothic-elevated` | `#261c3d` | Hover, carpeta seleccionada, cabeceras de pistas |
| `amethyst-core` | `#9333ea` | Acento primario, pista de vídeo y botones de acción principal |
| `cathedral-beam` | `#d946ef` | Haz magenta/neón para playhead, selección activa y acciones IA |
| `rune-cyan` | `#38bdf8` | Pista de audio/efectos y telemetría |
| `arcane-gold` | `#f59e0b` | Pista de subtítulos/texto y marcadores de corte |
| `mist-text` | `#f3e8ff` | Texto principal de alto contraste |
| `ash-violet` | `#9c8bb8` | Rutas, breadcrumbs, marcas de tiempo y metadatos |

**Las 3 pantallas que generaremos primero en Stitch para tu visto bueno:**
1. **Pantalla 1 — Explorador de Carpetas-Contenido:**
   - Sidebar izquierda con botón destacado **Editar en Studio** + árbol jerárquico colapsable de subcarpetas + `+ Nueva subcarpeta`.
   - Barra superior con **breadcrumbs** (`Contenido 01 Dic / Brutos / Cocina`) + **buscador** + filtro (`Todos / Fotos / Vídeos`) + botón **Subir archivos**.
   - Área principal con tarjetas de subcarpetas y tarjetas de archivos multimedia.
2. **Pantalla 2 — Chron_0V4 Video Studio (`/studio/[blockId]`):**
   - Top bar minimal: volver a carpeta, título de proyecto, selector de relación de aspecto (`9:16`, `16:9`, `1:1`), **Undo / Redo**, switch **Preview / Código**, cambio de pestaña a **Personalización (Brandboard)** y botón **Exportar MP4**.
   - Columna izquierda: librería de medios de la carpeta (incluyendo subcarpetas) + herramientas esenciales de edición.
   - Zona central superior: reproductor HTML5/Canvas con overlay interactivo de texto/capas, transporte (Play/Pause, frame anterior/siguiente, reloj) **o** editor de **Código declarativo en vivo**.
   - Zona central inferior: **Timeline multipista** (Vídeo, Imagen/Capas, Texto/Subtítulos, Audio) con zoom, corte (`Blade`), recorte (`Trim`) y playhead magenta.
   - Columna derecha: **Copiloto IA de Edición** con chat y feed en vivo de operaciones aplicadas.
3. **Pantalla 3 — Dashboard de Personalización (Brandboard & Export):**
   - Configuración visual persistente por cliente: paleta de marca, fuente, estilo de subtítulos, LUT/filtro base, ritmo de corte, marca de agua, prompt de estilo IA y cola/historial de exportaciones MP4.

---

## Fase 1 — Esquema de Base de Datos y Explorador de Carpetas-Contenido

Todos los `ContentAsset` existentes conservarán `folderId = null` (raíz de su bloque), de modo que no se perderá ni modificará ningún archivo ya guardado.

### 1.1 Cambios en Prisma (`prisma/schema.prisma`)
- **`[NEW] ContentFolder`**: `id`, `contentBlockId`, `clientId`, `parentId` (autorrelación para subcarpetas anidadas ilimitadas), `name`, `color`, `createdBy`, `createdAt`, `updatedAt`.
- **`[MODIFY] ContentAsset`**: añadir campo opcional `folderId String?` + relación `ContentFolder?` (`onDelete: SetNull`).
- **`[NEW] VideoProject`**: `id`, `contentBlockId`, `clientId`, `title`, `aspectRatio` (`"9:16" | "16:9" | "1:1"`), `fps` (`30`), `compositionJson` (`@db.Text`), `lastExportAssetId`, `createdBy`, `updatedAt`.
- **`[NEW] ClientBrandboard`**: `id`, `clientId` (`@unique`), `primaryColor`, `accentColor`, `fontFamily`, `captionStyleJson` (`@db.Text`), `defaultFilter`, `pacingPreset`, `watermarkAssetId`, `stylePrompt` (`@db.Text`), `updatedAt`.

### 1.2 Endpoints del Explorador
- **`[NEW] src/app/api/clients/[id]/content-blocks/[blockId]/folders/route.ts`**:
  - `GET`: devuelve todas las carpetas del bloque para construir el árbol.
  - `POST`: crea una subcarpeta en la raíz o dentro de `parentId`.
  - `PATCH`: renombra o mueve una carpeta validando que no se mueva dentro de sí misma ni de un descendiente (anti-ciclos).
  - `DELETE`: elimina una subcarpeta reasignando sus hijos/archivos a la carpeta padre (`parentId` o raíz) para no borrar medios por accidente.
- **`[MODIFY] src/app/api/clients/[id]/content-blocks/[blockId]/assets/route.ts`**:
  - `POST`: aceptar `folderId` opcional en la subida multipart.
  - `PATCH`: mover uno o varios `ContentAsset` entre subcarpetas (`folderId`).

### 1.3 Interfaz del Explorador (`src/components/clients/ContentFolderModal.tsx`)
- Layout de 2 columnas Dark-Fantasy replicado desde la **Pantalla 1 de Stitch**:
  - Toolbar izquierda fija: botón prominente **Editar en Studio** (abre `/studio/[blockId]`), árbol recursivo de subcarpetas con expansión, contador por carpeta y botón `+ Nueva carpeta`.
  - Cabecera derecha: ruta clicable (**breadcrumbs**), input **Buscar** en tiempo real, pills (`Todos`, `Fotos`, `Vídeos`), selector de estado del bloque y zona **Subir archivos** directamente dentro de la subcarpeta activa.
  - Cuerpo principal: grid de subcarpetas + tarjetas de imágenes y vídeos (con acciones: previsualizar, **Mover a carpeta**, **Abrir en Studio**, descargar, eliminar).

---

## Fase 2 — Chron_0V4 Video Studio & Motor Declarativo basado en Código

### 2.1 Estructura de Composición Declarativa (`src/lib/studio/compositionTypes.ts`)
Modelo JSON estricto, legible tanto como Timeline visual como en el editor de **Código** en vivo:
- `meta`: `{ title, aspectRatio: "9:16" | "16:9" | "1:1", width, height, fps: 30, background }`
- `brandStyle`: paleta, tipografía y estilo de subtítulos aplicados desde el Brandboard o editados manualmente.
- `tracks[]`: pistas ordenadas (`video`, `overlay` para imágenes/stickers, `text` para títulos/subtítulos, `audio`):
  - Cada `clip` incluye: `id`, `assetId`, `startSec`, `durationSec`, `trimStartSec`, `trimEndSec`, `speed` (`0.5x–2.5x`), `volume`, `filter` (`none`, `dark-fantasy`, `cinematic`, `warm`, `bw`, `vivid`), `brightness`, `contrast`, `saturation`, `transitionIn` / `transitionOut` (`none`, `fade`, `zoom`, `slide`), `textProps` (`content`, `fontSize`, `color`, `bgColor`, `yPercent`, `animation`).
- `customCss` / `customOverlayHtml` opcional para grafismos avanzados controlados por código.

### 2.2 Componentes del Studio (`src/app/studio/[blockId]/page.tsx` + `src/components/studio/*`)
- **`StudioWorkspace.tsx`**: orquesta carga/guardado automático en BD (`/api/studio/[blockId]`), pila de **Undo / Redo** (hasta 50 pasos, compartida entre acciones manuales, edición en código y acciones del Copiloto IA), atajos de teclado (`Space`, `Ctrl+Z`, `Ctrl+Shift+Z`, `S` para cortar en playhead) y cambio entre vista **Editor** y **Dashboard de Personalización**.
- **`StudioPreviewPlayer.tsx`**:
  - Modo **Preview**: renderizado sincronizado en tiempo real combinando `<video>` HTML5 + capas superpuestas (imágenes, filtros CSS equivalentes a FFmpeg, transiciones y texto animado).
  - Modo **Código**: editor de código estructurado (con validación Zod instantánea y botón *Aplicar* / auto-sync) donde se visualiza y edita la composición declarativa en directo.
- **`StudioTimeline.tsx`**: línea de tiempo multipista Dark-Fantasy con regla temporal, playhead arrastrable magenta (`#d946ef`), ajuste de duración/recorte desde los extremos, herramienta **Cortar en playhead (`Split`)**, duplicar, silenciar y reordenar pistas.
- **`StudioToolsSidebar.tsx`**: librería de archivos de la carpeta + subcarpetas + inspector contextual del clip seleccionado (recorte, velocidad, filtro, color, transición, volumen o texto).

---

## Fase 3 — Copiloto IA de Edición en Vivo (Panel Derecho)

### 3.1 API con Tool-Calling (`src/app/api/studio/[blockId]/ai/route.ts`)
- Conectado a Gemini (`@google/genai`), recibe el prompt del usuario + un resumen compacto de la composición actual (`tracks`, `clips`, `aspectRatio`, `brandboard`) y los medios disponibles en la carpeta (`assets` con tipo y duración/nombre).
- Declara herramientas ejecutables directamente sobre el proyecto:
  - `add_clip_to_track(assetId, track, startSec, durationSec)`
  - `trim_clip(clipId, trimStartSec, durationSec)`
  - `split_clip(clipId, atSec)`
  - `set_clip_effects(clipId, filter, speed, volume, transitionIn, transitionOut)`
  - `add_text_overlay(text, startSec, durationSec, stylePreset, yPercent)`
  - `apply_brandboard_style(presetName)`
  - `set_aspect_ratio(aspectRatio)`
  - `remove_clip(clipId)`
- El backend ejecuta las mutaciones sobre un clon validado de `compositionJson` y devuelve el mensaje + `operations[]` ejecutadas.

### 3.2 Feedback Visual en Directo (`StudioAiCopilot.tsx`)
- Al responder el Copiloto IA, el Studio aplica la secuencia de operaciones en el timeline, resalta temporalmente (con pulso magenta `#d946ef`) los clips recién creados/recortados/modificados y muestra en el chat las tarjetas de acciones ejecutadas (*"Clip cortado en 04.2s"*, *"Aplicado filtro Dark-Fantasy"*) con botón directo **Deshacer (`Undo`)**.
- Chips de acciones rápidas de 1 clic (*"Montaje automático de 15s"*, *"Añadir subtítulos/título inicial"*, *"Aplicar estilo Brandboard"*, *"Ajustar para Reels 9:16"*).

---

## Fase 4 — Dashboard de Personalización (Brandboard) & Exportación MP4 con FFmpeg

### 4.1 Dashboard de Personalización (`StudioBrandboardDashboard.tsx`)
- Basado en la **Pantalla 3 de Stitch (Dark-Fantasy)**:
  - Selector y editor del **Brandboard** del cliente (`ClientBrandboard`): colores primario y de acento, tipografía por defecto, preset de subtítulos, LUT/filtro predeterminado, ritmo de edición (rápido Reels / pausado YouTube), logo/marca de agua (desde archivo de la carpeta) e instrucciones de estilo para el Copiloto IA.
  - Botón **Aplicar Brandboard al proyecto actual** (actualiza textos, colores y filtros de golpe, reversible con Undo).

### 4.2 Renderizado Server-Side con FFmpeg (`src/lib/studio/ffmpegRenderer.ts` + `POST /api/studio/[blockId]/export`)
- Traduce `compositionJson` a argumentos y `filter_complex` de **FFmpeg**:
  - Escalado/crop limpio a `1080x1920` (`9:16`), `1920x1080` (`16:9`) o `1080x1080` (`1:1`).
  - Fotos convertidas a streams de vídeo con duración (`-loop 1 -t durationSec`), cortes (`trim`/`setpts`), velocidad (`setpts`/`atempo`), filtros (`eq`/`hue`), transiciones (`xfade`) y textos (`drawtext`).
  - Mezcla de audio y salida H.264/AAC (`-movflags +faststart`) compatible con Instagram Reels, TikTok y YouTube.
- Al terminar el render, guarda el `.mp4` en `MEDIA_STORAGE_DIR` y crea automáticamente un `ContentAsset` dentro de una subcarpeta **`Exports`** del bloque del calendario.

**Entorno Docker vs. Windows local:** En `Dockerfile` añadiremos `ffmpeg` (`apk add --no-cache openssl libc6-compat ffmpeg`) para que en producción funcione de forma nativa. En Windows local, si no existe `ffmpeg` en el `PATH`, el endpoint devolverá un mensaje claro indicando que el renderizado final se ejecuta en el servidor Docker (o tras instalar FFmpeg en local), manteniendo el 100% de la edición y el Preview en vivo operativos.

---

## Plan de Verificación

### Pruebas Automatizadas
1. `npx.cmd prisma validate` y `npx.cmd prisma generate`
2. `npx.cmd tsc --noEmit`
3. `npx.cmd eslint src/`
4. `npm.cmd run build`

### Verificación Manual
1. **Explorador Dark-Fantasy:** abrir una carpeta en Entregables → crear subcarpetas anidadas (`Brutos / Cocina`), subir fotos/vídeos, buscar por nombre, navegar por breadcrumbs, mover un archivo y pulsar **Editar en Studio** en la barra izquierda.
2. **Video Studio + Código + Copiloto IA:** en `/studio/[blockId]`, añadir clips, cortar/recortar en timeline, alternar **Preview ↔ Código** y pedir cambios al Copiloto IA de la derecha comprobando que los clips se actualizan y animan en directo y que **Undo/Redo** revierte correctamente.
3. **Brandboard & Exportación:** configurar un **Brandboard** para el cliente, aplicarlo al proyecto y ejecutar **Exportar MP4** verificando que aparece guardado en la subcarpeta `/Exports`.
