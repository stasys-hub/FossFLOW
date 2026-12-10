# ADR-0004 UI/UX Overhaul, Canvas Controls, and Native SVG Export

- **Status:** Proposed
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

Even after fixing the worst interaction bugs (reload loop, stale closures, label click blocking, GSAP scroll lag), the existing UI/UX and canvas fundamentals remain fragile:

- State is split awkwardly across three Zustand stores (`modelStore`, `sceneStore`, `uiStateStore`) plus `App.tsx` `localStorage`.
- Basic desktop diagramming controls are missing or broken: wheel zoom zooms to viewport center instead of cursor position, there is no multi-select / marquee selection, no copy/paste/duplicate, no `Delete`/`Backspace` deletion of selected elements, no arrow-key nudging, and no clean alignment/snapping feedback.
- UI components rely heavily on MUI v5 + Emotion (~7+ MB uncompressed bundle) with dated toolbar/dialog layouts.
- Image export uses abandoned `dom-to-image` (raster-only, brittle with CSS transforms and external assets).

Backwards compatibility with the old UI or state layout is not required.

## Options Considered

1. **Option A (Recommended) - Single Document Store (Command Pattern) + Full Canvas Control Remap + Native SVG Export + Tailwind CSS v4 + Radix/Base UI (or shadcn-style local primitives)**
   - Pros: Drastically smaller bundle (removes MUI + Emotion), total design freedom for a modern Figma/Excalidraw-grade floating HUD, accessible primitives out of the box, clean single-store undo/redo command stack, crisp vector SVG export (usable in docs, PRs, slides, and MCP outputs).
   - Cons: Larger UI rewrite effort compared to keeping MUI.
2. **Option B - Same Document Store + Canvas Remap + Native SVG Export, keeping MUI v6/v7**
   - Pros: Incremental component migration without rewriting existing MUI panels at once.
   - Cons: Keeps heavy Emotion/MUI runtime and harder-to-customize canvas HUD styling.

## Decision

Adopt **Option A** in two clear stages (plumbing first, visual shell second):

### Stage 1 - Canvas & State Foundation

- Consolidate model + derived scene state into a clean **single document store** backed by pure commands from `fossflow-core` (deterministic undo/redo stack with transaction grouping).
- Remap core canvas interactions to modern desktop diagramming conventions:
  - **Zoom-to-cursor** on mouse wheel / pinch-zoom (preserving the world coordinate under the pointer), plus zoom-to-fit and zoom-to-selection.
  - **Spacebar + drag** and **middle-click drag** for panning from any tool; clean left-click drag for **marquee multi-select** (with optional empty-area pan setting).
  - **Multi-select** (`Shift+Click` and marquee box) for moving, deleting, duplicating, and grouping multiple nodes/zones.
  - **Standard keyboard shortcuts:** `Delete`/`Backspace` (delete selection), `Ctrl/Cmd+C`/`V`/`D` (copy/paste/duplicate), `Ctrl/Cmd+A` (select all), `Ctrl/Cmd+Z`/`Shift+Z` (undo/redo), arrow keys (nudge selected items by 1 tile), `Escape` (cancel/deselect).
  - Clean **connector routing and re-routing** with visible anchor handles, bidirectional/undirected/directed arrows, and labels.
- Implement **native vector SVG export** directly from `fossflow-core` (plus high-DPI PNG export rendered from that SVG via an offscreen canvas).

### Stage 2 - Modern UI Shell

- Replace MUI + Emotion with **Tailwind CSS v4 + accessible headless primitives (Radix UI / Base UI)** and a clean floating canvas HUD (compact top tool dock, collapsible left icon/asset library with search + custom icon manager, contextual right inspector panel, command palette `Ctrl/Cmd+K`, light/dark theme).

## Consequences

- Dramatically improves day-to-day diagramming ergonomics and removes the largest remaining bundle dependency (MUI + Emotion).
- Native SVG export works both in the browser and headlessly in `fossflow-core` / `fossflow-mcp`.
- Staging plumbing before visual shell lets us ship and test core canvas ergonomics early without a months-long big-bang rewrite.

## Verification

- Unit tests cover zoom-to-cursor math, marquee intersection, copy/paste ID remapping, command undo/redo, and deterministic SVG output.
- Playwright E2E suite verifies multi-select move/delete, zoom-to-cursor stability, keyboard shortcuts, and valid SVG + PNG exports.
