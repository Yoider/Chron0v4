# Plan de Rediseño Visual (UI Only): Dashboard de Clientes

> **Regla principal:** Rediseño **100% visual y de maquetación/estructura** de las interfaces que ya existen.  
> **Cero cambios de funcionalidad**, cero APIs nuevas, cero lógica/filtros nuevos y cero eliminación de acciones o botones existentes.

---

## 1. Objetivo
Mejorar la claridad visual, jerarquía, espaciado, contraste y estructura de presentación del módulo **Clientes** (`ClientsWorkspace` y sus 4 apartados: **Presupuestos**, **Entregables**, **Cobros** y **Árbol Temporal**) usando **Google Stitch MCP** como referencia visual coherente (estética **16-32 bits cyber-dark limpia**) y aplicándolo sobre nuestros componentes actuales manteniendo exactamente su comportamiento.

---

## 2. Fase 1 — Generación de Interfaces en Google Stitch MCP

```mermaid
flowchart LR
    A["1. stitch.create_project"] --> B["2. Vista 1: Presupuestos + Design System base"]
    B --> C["3. Vistas 2, 3 y 4 con el mismo Design System"]
    C --> D["4. Inspección visual y extracción de estructura CSS/Tailwind"]
    D --> E["5. Maquetación limpia en los componentes actuales"]
    E --> F["6. Verificación build + visual sin regresiones"]
```

1. Crear el proyecto en Stitch (`Chron_0V4 — Clients UI Redesign`) mediante `stitch.create_project`.
2. Generar con `stitch.generate_screen_from_text` (`deviceType: "DESKTOP"`) la vista base (**Shell + Presupuestos**) mapeando exactamente los controles y bloques actuales, para obtener un **Design System** unificado:
   - Fondos oscuros profundos (`#0b0a12`, `#12111d`, `#171528`), bordes nítidos (`#2c2647` / `#4d437a`), acentos semánticos (Cyan, Esmeralda, Ámbar, Púrpura).
   - Tipografía equilibrada (`Silkscreen` únicamente en encabezados cortos/badges y tipografía legible en cuerpos, importes y formularios).
3. Reutilizar ese mismo `designSystem` de Stitch para generar las otras 3 pantallas hermanas con los datos y botones actuales de cada apartado:
   - **Pantalla 2:** Entregables (Tablero Mensual + Carpeta 16-32 bits + Checklist).
   - **Pantalla 3:** Cobros (3 KPI cards + historial de pagos).
   - **Pantalla 4:** Árbol Temporal (línea vertical + ramificaciones).
4. Consultar los resultados con `stitch.get_screen` para extraer proporciones, retículas y estilos Tailwind sin alterar props ni eventos de React.

---

## 3. Fase 2 — Shell Principal (`ClientsWorkspace.tsx`)

- **Cabecera global y KPIs:** mejor alineación y jerarquía visual entre título, badges KPI (`MRR`, `Activos`, `Prueba`, `Pend.`) y el botón `+ Nuevo Cliente` existente.
- **Rail izquierdo de clientes:** mantener el buscador, el filtro por estado y la lista actual, mejorando el diseño de cada tarjeta de cliente (mejor contraste entre cliente activo/inactivo, alineación de cuota `€/m` y badge de estado).
- **Barra de navegación superior fija:** refinar la agrupación visual entre el selector `Apartado: ... ▾`, el nombre del cliente, `Compartir`, `Opciones ▾`, `+ Crear ▾` y `CHRON-BIZ` para que respire mejor en escritorio y portátil sin cambiar su lógica actual.

---

## 4. Fase 3 — Reestructuración Visual de los 4 Apartados

### A. Presupuestos (`ClientProposalsPanel.tsx`)
- Mantener la ficha compacta del cliente (solo visible aquí) y todos los controles actuales de propuesta/PDF/WhatsApp.
- Reorganizar visualmente la jerarquía en 3 bloques limpios:
  1. **Cabecera de versión y acciones:** selector de versión (`v1`, `v2`...) + estado a la izquierda; botones de **Estudio PDF A4**, icono de **WhatsApp** y menú de opciones a la derecha.
  2. **Bloques de contexto comercial:** presentar *Arranque / Semana de Prueba* y *Creación Web* en una rejilla visual equilibrada de 2 columnas con mejor lectura.
  3. **Tarjetas de Planes:** mejorar la retícula (`grid`), espaciado interno, tamaño de precio, badge del plan *Recomendado* y listado visual de características, manteniendo intactos los botones de editar/añadir/eliminar plan.

### B. Entregables (`ClientDeliverablesPanel.tsx`, `ContentCalendarBoard.tsx`, `ContentFolderModal.tsx`)
- **Switch `Tablero Mensual | Checklist` y resumen (`fotos / vídeos / %`):** barra superior más limpia y estilizada sin añadir ni quitar modos.
- **Tablero Mensual:** mejorar proporciones de las celdas del calendario (`Lun–Dom`), contraste de días de otros meses vs mes activo, estética de las tiras/bloques de color y legibilidad de las tarjetas inferiores de carpetas del mes.
- **Carpeta 16-32 bits:** refinar el marco estilo folder pixel (pestaña superior, dropzone multi-archivo ya existente, rejilla de miniaturas y visor) manteniendo 100% la misma subida secuencial y endpoints.
- **Checklist:** mejorar separación visual entre barra de progreso, filas activas y sección colapsable de completados.

### C. Cobros (`ClientPaymentsPanel.tsx`)
- Conservar exactamente las **3 tarjetas resumen actuales** (`Cuota mensual base`, `Cobrado total`, `Pendiente de cobro`) y el botón `+ Registrar cobro`, mejorándolas visualmente con iconos, bordes semánticos y mejor contraste tipográfico.
- Rediseñar las filas del historial de cobros para distinguir de un vistazo estado (`Pagado`, `Pendiente`, `Vencido`), concepto, importe en `€`, fecha/método y el botón `Marcar pagado`.

### D. Árbol Temporal (`ClientTimelineTree.tsx`)
- Conservar los botones actuales (`Sintetizar IA`, `+ Añadir hito`, `Ramificar`, `Eliminar`) y la jerarquía padre/hijo existente.
- Mejorar la estructura visual de la **línea temporal vertical**, conectores entre nodos padre e hijos, iconos/badges por tipo de evento y espaciado de las tarjetas para facilitar la lectura cronológica.

---

## 5. Fase 4 — Verificación (Cero Regresiones)

1. **Comprobación técnica tras editar la UI:**
   - `npx.cmd next typegen`
   - `npx.cmd tsc --noEmit`
   - `npx.cmd eslint src/`
   - `npm.cmd run build`
2. **Comprobación funcional y visual en `http://localhost:3001`:**
   - Confirmar que todas las acciones existentes siguen operando igual (crear/editar cliente, propuestas + PDF + WhatsApp, bloques semanales + subida múltiple en carpeta, cobros, hitos del árbol, compartir por usuario/PIN).
   - Confirmar que *La Casa de los Abuelos Alipapa* y la cuenta de *Jary* permanecen intactos.
