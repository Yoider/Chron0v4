# Plan de Ejecución — Sistema Colaborativo de Contenido, Tablero Mensual, Folder 16-32 Bits & Limpieza Legacy

> **Ámbito:** Reestructuración colaborativa de **Clientes & Proyectos** en **Chron_0V4**, limpieza de la interfaz antigua (`/beta`), diseño de base de datos sin redundancia y arquitectura de almacenamiento segura para entorno local + despliegue en **Hostinger KVM 2**.

---

## 1. Resumen Ejecutivo y Objetivos

1. **Cabecera limpia en `Clientes & Proyectos`:** mostrar la tarjeta de cabecera completa del cliente (cuota, resumen editable y enlaces) **únicamente en `Presupuestos`**. En `Entregables`, `Cobros` y `Árbol Temporal`, ocultarla para liberar pantalla y mantener solo una barra `<nav>` superior fija con el nombre compacto, el botón **`Compartir`** y **`Opciones ▾`**.
2. **Eliminación de la interfaz legacy (`/beta`):** retirar todo el código muerto de la UI antigua sin tocar ni borrar tablas o datos reales en PostgreSQL.
3. **Tablero Mensual de Bloques de Contenido (`Entregables`):** calendario mensual completo (Lun–Dom) donde se selecciona un rango de días (arrastre o 2 clics) para crear un **Bloque de Contenido** visual, con popover interactivo (**Mostrar contenido**, **Modificar rango**, **Eliminar**), alternable en 1 clic con el **Checklist** de entregables.
4. **Ventana Emergente "Folder 16-32 bits":** modal con estética retro-técnica (`Silkscreen`, pestaña superior de carpeta, bordes pixel `2px`, sombras duras `3px 3px 0`) para subir múltiples fotos/vídeos (*Drag & Drop* o selector móvil/PC), previsualizar miniaturas, reproducir vídeos con streaming `HTTP 206 Range`, ampliar en lightbox, descargar y ver quién subió cada archivo.
5. **Acceso Colaborativo Simple (`/share/[token]`):** generar desde cada cliente un enlace privado (con **PIN opcional** y **precios/cobros ocultos** por defecto) para que tu compañera acceda únicamente a la ficha técnica de ese cliente (*La Casa de los Abuelos Alipapa*) y suba fotos/vídeos directamente a sus carpetas semanales.
6. **Almacenamiento blindado para Hostinger KVM 2 y Git:**
   - `/storage/` bloqueado en `.gitignore` para impedir que se suban archivos multimedia al repositorio Git.
   - Variable `MEDIA_STORAGE_DIR` desacoplada para guardar en `/var/data/chron0v4-media` (fuera del repositorio) en el VPS, manteniendo en PostgreSQL solo rutas relativas (`<clientId>/<blockId>/<uuid>.<ext>`).

---

## 2. Arquitectura General del Flujo

```mermaid
flowchart LR
    Y["Yoider (Chron_0V4 /?view=clients)"] -->|Genera enlace + PIN opcional| S["Portal Colaborativo (/share/token)"]
    S -->|Aislado a 1 cliente sin precios| C["Compañera de trabajo"]
    Y --> B["Tablero Mensual de Bloques de Contenido"]
    C --> B
    B -->|Clic en rango de días| P["Popover: Mostrar contenido · Modificar rango · Eliminar"]
    P -->|Mostrar contenido| F["Folder Modal 16-32 bits (Fotos y Vídeos)"]
    F <-->|Upload multipart + HTTP 206 Range| API["APIs REST (/api/media y /api/clients)"]
    API <--> DB["PostgreSQL (ContentBlock, ContentAsset, ClientShareAccess)"]
    API <--> DISK["MEDIA_STORAGE_DIR (Local ./storage/clients | KVM 2 /var/data/chron0v4-media)"]
```

---

## 3. Fase 0 — Limpieza de Interfaz Legacy (`/beta`) y Ajuste de Cabecera en `Clientes`

### 3.1 Retirada segura de `/beta` (solo frontend obsoleto)
Actualmente `/beta` ([src/app/beta/page.tsx](file:///d:/DEV/ChroN0v4/src/app/beta/page.tsx)) carga `LegacyOsWorkspace`, totalmente desvinculado del workspace principal ([Chron0v4Workspace.tsx](file:///d:/DEV/ChroN0v4/src/components/chron0v4/Chron0v4Workspace.tsx)). Para limpiar sin romper dependencias compartidas:

- **[MOVE]** `src/components/networking/MemoryDrawer.tsx` → `src/components/chron0v4/MemoryDrawer.tsx` (usado por `Chron0v4Workspace`).
- **[MOVE]** Tipo `NetworkingChatPanelVoiceProps` → `src/types/index.ts` (referenciado por `Chron0v4ChatArea.tsx`).
- **[MODIFY]** [Chron0v4Workspace.tsx](file:///d:/DEV/ChroN0v4/src/components/chron0v4/Chron0v4Workspace.tsx) y [Chron0v4ChatArea.tsx](file:///d:/DEV/ChroN0v4/src/components/chron0v4/Chron0v4ChatArea.tsx) para apuntar a los nuevos imports.
- **[MODIFY]** [gmailConfig.ts](file:///d:/DEV/ChroN0v4/src/lib/gmail/gmailConfig.ts): actualizar fallback de redirección `/beta?tab=networking` → `/?view=companies`.
- **[DELETE]** Únicamente carpetas/archivos de UI legacy:
  - `src/app/beta/`
  - `src/components/beta/`
  - `src/components/dashboard/` (`OverviewView`, `Operations2View`)
  - `src/components/layout/` (`Sidebar`, `Navbar`)
  - `src/components/calendar/`
  - `src/components/habits/`
  - `src/components/drop-mind/`
  - `src/components/ai/` (`GlobalCopilotDrawer`)
  - Vistas antiguas dentro de `src/components/networking/`
- **Sin cambios destructivos en BD:** se conservan las tablas Prisma existentes (`CompanyLead`, `Habit`, `ProjectTask`, etc.) para no perder ningún dato histórico.

### 3.2 Cabecera condicional en `ClientsWorkspace`
- **[MODIFY]** [ClientsWorkspace.tsx](file:///d:/DEV/ChroN0v4/src/components/clients/ClientsWorkspace.tsx):
  - Mostrar la tarjeta completa de cabecera del cliente únicamente cuando `activeTab === "proposals"`.
  - En `deliverables`, `payments` y `tree`, ocultar esa tarjeta y dejar en la barra `<nav>` superior fija: selector **`Apartado: ... ▾`**, nombre compacto del cliente activo, botón **`Compartir`**, botón **`+ Crear ▾`** y menú **`Opciones ▾`**.

---

## 4. Fase 1 — Base de Datos Relacional Compacta (`prisma/schema.prisma`)

Solo se añaden **3 modelos nuevos** y **1 campo FK opcional** en `ClientDeliverable`, evitando duplicación de datos:

```prisma
enum ContentBlockStatus {
  PLANNED
  SHOOTING
  EDITING
  READY
  PUBLISHED
}

enum MediaKind {
  PHOTO
  VIDEO
  DOCUMENT
}

enum CollaboratorRole {
  EDITOR
  VIEWER
}

model ContentBlock {
  id           String              @id @default(uuid())
  clientId     String
  client       Client              @relation(fields: [clientId], references: [id], onDelete: Cascade)
  title        String
  startDate    String              // Formato "YYYY-MM-DD"
  endDate      String              // Formato "YYYY-MM-DD"
  color        String              @default("#8b5cf6")
  status       ContentBlockStatus  @default(PLANNED)
  notes        String?             @db.Text
  createdBy    String              @default("Yoider")
  assets       ContentAsset[]
  deliverables ClientDeliverable[]
  createdAt    DateTime            @default(now())
  updatedAt    DateTime            @updatedAt

  @@index([clientId, startDate, endDate])
}

model ContentAsset {
  id             String       @id @default(uuid())
  contentBlockId String
  contentBlock   ContentBlock @relation(fields: [contentBlockId], references: [id], onDelete: Cascade)
  clientId       String
  client         Client       @relation(fields: [clientId], references: [id], onDelete: Cascade)
  fileName       String
  mimeType       String
  mediaKind      MediaKind    @default(PHOTO)
  sizeBytes      Int
  storagePath    String       // Solo ruta relativa: "<clientId>/<blockId>/<uuid>.<ext>"
  uploadedBy     String       @default("Yoider")
  caption        String?
  createdAt      DateTime     @default(now())

  @@index([contentBlockId, createdAt])
  @@index([clientId])
}

model ClientShareAccess {
  id               String           @id @default(uuid())
  clientId         String
  client           Client           @relation(fields: [clientId], references: [id], onDelete: Cascade)
  shareToken       String           @unique
  collaboratorName String
  role             CollaboratorRole @default(EDITOR)
  pinHash          String?
  showPricing      Boolean          @default(false)
  isActive         Boolean          @default(true)
  lastAccessedAt   DateTime?
  createdAt        DateTime         @default(now())
  updatedAt        DateTime         @updatedAt

  @@index([clientId, isActive])
}
```

Y en `model Client` y `model ClientDeliverable`:
- En `Client`: añadir `contentBlocks ContentBlock[]`, `contentAssets ContentAsset[]`, `shareAccesses ClientShareAccess[]`.
- En `ClientDeliverable`: añadir `contentBlockId String?` + `contentBlock ContentBlock? @relation(fields: [contentBlockId], references: [id], onDelete: SetNull)` + `@@index([contentBlockId])`.
- En [src/app/api/schema/overview/route.ts](file:///d:/DEV/ChroN0v4/src/app/api/schema/overview/route.ts): incorporar las 3 nuevas tablas al clúster 3D de Clientes, omitiendo explícitamente campos sensibles (`shareToken`, `pinHash`).

---

## 5. Fase 2 — Almacenamiento Protegido para Local y Hostinger KVM 2

### 5.1 Reglas de seguridad Git y persistencia en servidor
- **[MODIFY]** [.gitignore](file:///d:/DEV/ChroN0v4/.gitignore): añadir `/storage/` para que ninguna carpeta ni archivo multimedia subido localmente pueda rastrearse o enviarse a Git.
- **[MODIFY]** [.env.example](file:///d:/DEV/ChroN0v4/.env.example): documentar:
  - `MEDIA_STORAGE_DIR` (opcional en local: por defecto usa `./storage/clients`; en Hostinger KVM 2 se configura **fuera del repo**, p. ej. `/var/data/chron0v4-media`).
  - `SHARE_COOKIE_SECRET` (clave HMAC para firmar cookies `HttpOnly` de validación de PIN en `/share/[token]`).
- **Por qué protege tus archivos en Hostinger KVM 2:**
  - La BD guarda exclusivamente rutas relativas (`<clientId>/<blockId>/<uuid>.<ext>`).
  - Un `git pull`, `git reset`, rebuild o re-clonado en `/var/www/chron0v4` **nunca** tocará `/var/data/chron0v4-media`.

### 5.2 Servicio de almacenamiento (`src/lib/clients/mediaStorage.ts` `[NEW]`)
- `resolveStorageRoot()`: lee `process.env.MEDIA_STORAGE_DIR` o cae a `path.join(process.cwd(), "storage", "clients")`.
- Validación estricta anti *path-traversal* (`path.resolve` verificando prefijo del directorio raíz).
- Límites y MIME permitidos: fotos (`image/jpeg`, `image/png`, `image/webp`, `image/heic`, máx. `25 MB`), vídeos (`video/mp4`, `video/quicktime`, `video/webm`, máx. `250 MB`), documentos (`application/pdf`, máx. `20 MB`).
- Guardado seguro con UUID + extensión saneada (`saveMediaFile`) y eliminación limpia al borrar asset o bloque (`deleteMediaFile`).
- Streaming por rango (`openMediaStream(relPath, rangeHeader)`) usando `fs.createReadStream(fullPath, { start, end })` para reproducir vídeos fluida e instantáneamente desde navegador y móvil (`HTTP 206 Partial Content`).

### 5.3 Configuración recomendada en Hostinger KVM 2 (Nginx + PM2/Docker)
```bash
# En el VPS (fuera de la carpeta Git del proyecto)
sudo mkdir -p /var/data/chron0v4-media
sudo chown -R $USER:$USER /var/data/chron0v4-media

# En .env del servidor
MEDIA_STORAGE_DIR="/var/data/chron0v4-media"
SHARE_COOKIE_SECRET="cadena-aleatoria-larga"
```
> En el bloque `server` de Nginx del VPS, añadir `client_max_body_size 300M;` para permitir subida de vídeos desde móvil sin corte `413 Request Entity Too Large`.

---

## 6. Fase 3 — Servicios Backend, Seguridad y Endpoints REST

### 6.1 Capa de servicio (`src/lib/clients/contentService.ts` `[NEW]`)
- Validación Zod para `ContentBlock`, `ContentAsset` y `ClientShareAccess`.
- Gestión de bloques por cliente y mes (`listContentBlocks(clientId, month?)`, `createContentBlock`, `updateContentBlock`, `deleteContentBlock` eliminando sus ficheros físicos en disco).
- Gestión de assets (`createContentAsset`, `deleteContentAsset`).
- Gestión de enlaces compartidos:
  - Token criptográfico (`crypto.randomBytes(24).toString("base64url")`).
  - Hash de PIN con `crypto.scryptSync` + salt por registro.
  - Firma HMAC-SHA256 de cookie `HttpOnly; SameSite=Lax` por token para mantener la sesión tras introducir el PIN.
  - Payload filtrado `getSharedClientBundle(token)`: devuelve únicamente datos del cliente autorizado (nombre, rubro, contacto, Instagram, Google Maps, web demo/prod, resumen operativo si aplica, bloques mensuales, assets y entregables sin importes si `showPricing === false`).

### 6.2 Endpoints API (`src/app/api/`)
Todos los `GET` dinámicos incluirán `await connection()` según las reglas de Next.js 16 (`cacheComponents: true`):

| Ruta | Métodos | Función |
| :--- | :--- | :--- |
| `/api/clients/[id]/content-blocks` | `GET`, `POST`, `PATCH`, `DELETE` | Listar bloques del mes con contadores, crear rango, modificar rango/estado y borrar |
| `/api/clients/[id]/content-blocks/[blockId]/assets` | `GET`, `POST`, `DELETE` | Listar carpeta, subir `multipart/form-data` (múltiples archivos) y borrar asset |
| `/api/clients/[id]/share` | `GET`, `POST`, `PATCH`, `DELETE` | Crear enlace para colaboradora, pausar/activar, cambiar PIN y revocar |
| `/api/share/[token]` | `GET`, `POST`, `PATCH`, `DELETE` | Validar PIN, leer cliente compartido, crear/mover bloques y subir/borrar media como colaboradora (`role === EDITOR`) |
| `/api/media/[assetId]` | `GET` | Servir foto/vídeo con cabecera `Content-Type`, soporte `?download=1` y `HTTP 206 Range` (validando cookie/acceso cuando venga de enlace compartido) |

---

## 7. Fase 4 — Interfaz Visual 16-32 Bits (Tablero Mensual + Folder Modal + Portal)

### 7.1 Conmutador en `Entregables` (`ClientDeliverablesPanel.tsx` `[MODIFY]`)
- Cabecera compacta superior con 3 acciones limpias:
  - Conmutador visual **`📅 Tablero`** (activo por defecto) | **`☑ Checklist`** (conserva tu lista operativa de entregables con popups).
  - Indicadores rápidos por icono (n.º de bloques del mes / fotos / vídeos).

### 7.2 Tablero Mensual de Bloques (`ContentCalendarBoard.tsx` `[NEW]`)
- **Navegación mensual:** `◀ Mes Año ▶` + botón `Hoy` + botón **`+ Nuevo Bloque`**.
- **Cuadrícula mensual completa (Lun–Dom):**
  - Selección interactiva de rango de días mediante clic inicio → clic fin (o arrastre): ilumina los días seleccionados con borde neón retro y abre un **mini-popover** rápido (*Nombre del bloque, p. ej. "Semana 1 · 2 Reels", selector de 5 colores neón y Crear*).
  - **Cintas visuales de bloque** sobre los días asignados con icono de carpeta, título corto, badge de estado y contadores visuales (`📷 4 · 🎬 2`) sin sobrecarga de texto.
  - **Popover de bloque al hacer clic:**
    1. **`Mostrar contenido`** → abre directamente el **Folder Modal 16-32 bits**.
    2. **`Modificar rango`** → popup compacto para cambiar título, fechas inicio/fin, color, estado (`Planificado / Rodaje / Edición / Listo / Publicado`) o notas de pauta.
    3. **`Eliminar bloque`** (con confirmación si contiene archivos).

### 7.3 Ventana Emergente "Folder 16-32 bits" (`ContentFolderModal.tsx` `[NEW]`)
- Diseño adaptado a Chron_0V4 con estética **carpeta 16-32 bits**:
  - Pestaña superior tipo *folder tab* (`Silkscreen`, rango de fechas `01–07 DIC` y estado).
  - Contenedor principal con bordes marcados `2px`, sombras duras pixel `3px 3px 0 #07070c` y barras de herramientas compactas con iconos.
- **Interior limpio y práctico:**
  - **Barra superior:** pestañas filtro por icono (`Todos`, `Fotos`, `Vídeos`) + botón rápido **`+ Subir fotos / vídeos`** (acepta selección múltiple desde móvil o PC) + estado del bloque.
  - **Zona Drag & Drop integrada** (compacta cuando ya hay archivos, destacada cuando la carpeta está vacía) con barra de progreso de subida.
  - **Rejilla de tarjetas visuales:**
    - Foto: miniatura nítida `aspect-square`, nombre corto, peso (`MB`), badge de autor (`Yoider` / `Compañera`), botones de icono **Ver** (lightbox) / **Descargar** / **Borrar**.
    - Vídeo: thumbnail/badge `VIDEO` pixel + botón **Reproducir** en visor modal con reproductor HTML5 y streaming progresivo.

### 7.4 Modal Compartir (`ClientShareModal.tsx` `[NEW]`) y Portal Colaborativo (`/share/[token]/page.tsx` `[NEW]`)
- **`ClientShareModal.tsx`:** listado de accesos del cliente, formulario breve (`Nombre de compañera`, `PIN numérico opcional`, switch `Ocultar precios y cobros` en OFF por defecto), botón **`Copiar enlace`** en 1 clic, toggle Pausar/Activar y Revocar.
- **`/share/[token]` + `SharedClientPortal.tsx` `[NEW]`:**
  - Si requiere PIN: pantalla limpia con input numérico de 4–6 dígitos y acceso directo.
  - Una vez dentro: cabecera compacta con ficha técnica del cliente (*La Casa de los Abuelos Alipapa*, dirección y botón directo a **Google Maps**, **Instagram** y **Contacto: Alejandra**), guía/pauta del bloque seleccionado y el **Tablero Mensual + Folder 16-32 bits** optimizado tanto para ordenador como para **móvil** (subida directa desde galería).
  - Cero exposición de tus otros clientes, correos Gmail, empresas ni datos económicos privados.

---

## 8. Fase 5 — Plan de Verificación y Criterios de Aceptación

### 8.1 Pruebas Automatizadas y Compilación
```powershell
npx.cmd prisma db push
npx.cmd prisma generate
npx.cmd tsc --noEmit
npx.cmd eslint src/
npm.cmd run build
```
- Verificar mediante `git status` que ningún archivo dentro de `storage/` aparece como trackeado ni pendiente de commit.

### 8.2 Verificación E2E en Navegador (Sin alterar datos reales)
1. Abrir `http://localhost:3001/?view=clients` sobre un cliente temporal `"Cliente Prueba Collab"` (eliminado al finalizar; *La Casa de los Abuelos Alipapa* intacta).
2. Confirmar que al cambiar de `Presupuestos` a `Entregables` / `Cobros` / `Árbol`, la cabecera del cliente queda oculta y solo permanece la barra `<nav>` superior fija.
3. Confirmar que `/beta` ya no existe y que `Copiloto`, `Semana`, `Empresas`, `Topología IA` y `Esquema DB 3D` siguen funcionando con `0` errores.
4. En `Entregables → Tablero`: seleccionar un rango de días, crear un **Bloque de Contenido**, hacer clic sobre él, probar **`Modificar rango`** y abrir **`Mostrar contenido`** (Folder 16-32 bits).
5. Subir un archivo de imagen de prueba, comprobar que se guarda en disco fuera de Git, se renderiza su miniatura, funciona la descarga y el borrado.
6. Generar un enlace `/share/[token]` con PIN opcional, abrirlo en una sesión/pestaña separada, validar el PIN, verificar que solo se ve ese cliente sin importes de cobro, subir otro archivo como compañera y comprobar que aparece en vivo en tu Chron_0V4.
7. Eliminar `"Cliente Prueba Collab"` y sus archivos temporales al terminar, validando **`0` errores de consola** y **`0` errores HTTP 4xx/5xx** en todas las rutas probadas.
