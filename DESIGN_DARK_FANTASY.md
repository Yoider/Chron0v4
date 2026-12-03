# Chron_0V4 Dark-Fantasy Studio — Design System

## 1. Visual Theme & Atmosphere
Gothic obsidian cathedral anchored by deep void blacks, layered stone neutrals, royal plum shadow (`#1b082d`), muted lilac (`#d7bdec`), shadowed amethyst (`#110816` / `#d2c1d6`), and aged parchment stone (`#71685c` / `#d1c5b6`). **NO neon pink / harsh magenta (`#d946ef` is explicitly retired).** High-precision developer/creator tool aesthetic combining retro-pixel tactical `Silkscreen` headlines with crisp `Inter` and `JetBrains Mono` code readability.

**Scoped usage:** Applies ONLY to the Content Folder Explorer and the Chron_0V4 Code-Driven Video Studio (`/studio/[blockId]`).

---

## 2. Reconfigured Color Palette (Synced with Stitch `assets/e97dfb7d3a15435da0f9aa3da1074bab`)

| Token | Hex | Role |
| --- | --- | --- |
| `obsidian-void` | `#07050c` | Main studio backdrop, player viewport void (override neutral) |
| `surface-container-lowest` | `#100d15` | Deepest inset containers, code viewport, timeline tracks |
| `surface` / `background` | `#15121a` | Main workspace surface |
| `surface-container-low` | `#1d1a23` | Sidebars (folder tree, media library, editing tools, AI copilot panel) |
| `surface-container` | `#211e27` | Cards, timeline clips, brandboard modules, file rows |
| `surface-container-high` | `#2c2832` | Hover states, active folder rows, track headers, code block headers |
| `surface-container-highest` / `bright` | `#37333d` / `#3b3741` | Elevated chips, active buttons, subtle dividers |
| `primary` | `#d7bdec` | Muted lilac focal highlight (headlines, active playhead, primary icons) |
| `primary-container` | `#1b082d` | Deep royal plum container for primary CTAs & active video track (`on: #8b749f` / `#f0dbff`) |
| `secondary` | `#d2c1d6` | Dusty amethyst secondary highlight (`secondary-container: #514556`) |
| `tertiary` | `#d1c5b6` | Aged gothic parchment/bone accent (`tertiary-container: #161109`, seed `#71685c`) |
| `on-surface` | `#e7e0ec` | Primary high-contrast body text |
| `on-surface-variant` | `#ccc4ce` | Breadcrumbs, paths, timecodes (`00:04.20`), file metadata |
| `outline` / `outline-variant` | `#968e98` / `#4a454d` | Hairline gothic rim borders |
| `error` / `error-container` | `#ffb4ab` / `#93000a` | Destructive/error states |

---

## 3. Typography & Iconography
- **Display & Section Labels:** `Silkscreen` (`headline-lg` 24px bold, `headline-md` 18px bold, `headline-sm` 14px, micro-labels 10px)
- **UI Body & Chat:** `Inter` (`12px` / `14px` / `16px`)
- **Code, Timecodes & Paths:** `JetBrains Mono` (`12px`–`13px`, tabular-nums for timecodes `00:04.20 / 00:15.00`, file sizes, breadcrumbs)
- **Icons:** `Material Symbols Outlined` (with filled variants `FILL: 1` for active folders, AI actions, play/pause, cut blade)

---

## 4. Layout & Surface Rules
- Surfaces separate cleanly by tonal step (`#07050c` → `#100d15` → `#15121a` → `#1d1a23` → `#211e27` → `#2c2832`) paired with thin gothic rim borders (`1px solid rgba(74,69,77,0.45)`) and sharp corners (`2px` / `4px` / `8px`).
- Key focal triggers (`Editar en Studio`, `Exportar MP4`, preview frame) use deep plum `#1b082d` containers, muted lilac `#d7bdec` accents, and subtle dark violet cathedral glow (`radial-gradient(circle at 50% 0%, rgba(27,8,45,0.45), transparent 65%)`).
- Crisp dark pixel-art drop shadows (`2px 2px 0px #040208`) on tactical buttons and floating timeline ribbons.
