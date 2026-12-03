# Chron_0V4 — Design System (`DESIGN.md`)

## Brand Aesthetic
- **Theme:** 16-32 bit Cyber-Dark CRM & Operations Workspace (clean retro-pixel accents combined with modern layout clarity and generous breathing room).
- **Atmosphere:** Deep obsidian surfaces, subtle 24px technical dot/line grid on the root canvas, crisp pixel borders, hard 2px–3px pixel drop shadows reserved strictly for interactive buttons, highlighted plan cards, and retro content folders.

## Color Tokens
- **Canvas Background (`--bg-main`):** `#0c0c12`
- **Primary Surface (`--bg-surface`):** `#14141e`
- **Elevated / Card Surface:** `#131220` and `#161425`
- **Surface Hover (`--bg-surface-hover`):** `#1b1b29`
- **Active Surface:** `#222234`
- **Subtle Borders:** `#262436` and `#2d2848`
- **Pixel Frame Borders:** `#3d3957` and `#4d437a`
- **Primary Brand Accent (Purple):** `#8b5cf6` / `#7c3aed` (`--purple-dark`: `#23193d`, `--purple-light`: `#c4b5fd`)
- **Primary Interactive / Share (Cyan):** `#06b6d4` (tinted surface `#16272e`)
- **Success / Active / Revenue / Paid (Emerald):** `#10b981` (tinted surface `#0e1b18`)
- **Folders / Videos / Pending / Visits (Amber):** `#f59e0b` (tinted surface `#22170e`)
- **Overdue / Danger (Rose):** `#f43f5e`
- **Primary Text:** `#ffffff` and `#dedcee`
- **Muted Metadata Text:** `#c4b5fd` at 70% opacity

## Typography
- **Display / Section Headers / Tags:** `"Silkscreen"`, monospace — uppercase, compact titles, crisp micro-labels, never used for long paragraphs.
- **UI Body & Descriptions:** `"Inter"`, sans-serif (`font-chat`) — clean, high legibility for client summaries, feature checklists, and notes.
- **Metrics, Prices, Dates & Controls:** `"JetBrains Mono"`, monospace — tabular clarity for `€/mes`, dates, counts, and status badges.

## Geometry, Borders & Elevation
- **Radius:** Sharp crisp corners (`rounded-sm` = `4px`, `rounded-md` = `6px`). Never pill-shaped cards.
- **Hard Pixel Shadows:** `box-shadow: 3px 3px 0px #08080d` for featured cards/folders and `2px 2px 0px #06060a` for `.cyber-btn` buttons.
- **Hierarchy Rules:** Keep card padding balanced (`12px–16px`), avoid crowded text walls, prefer concise icon+label actions and distinct semantic badges.
