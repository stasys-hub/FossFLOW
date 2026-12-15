# Feature Ideas Backlog

Candidate features and their planning status. Nothing here is approved for implementation until it is scheduled below and, where needed, its ADR is accepted. Ideas marked **ADR required** change the public diagram schema or the rendering model and need an accepted ADR first (see [AGENTS.md](../AGENTS.md)).

---

## Next Up (maintainer-selected, 2026-12-13)

The maintainer selected these ideas for implementation **after the legacy cleanup** (`chore/remove-legacy-packages`) lands on `main`:

1. **I-5 Animated connectors** that show data flow, plus **I-6 step-through presentation mode**.
2. **I-7 Smoother interactions:** placement previews, snap feedback, and short animations on move and undo.

Planned delivery:

| Order | Branch | Scope | Gate |
|---|---|---|---|
| 1 | `feat/canvas-micro-interactions` *(Done)* | I-7: ghost placement preview, snap pulse, drop/connect target highlight, tweened move/undo/auto-layout transitions | None (no schema change) |
| 2 | `docs/adr-0007-animated-connectors-presentation` | ADR-0007 covering the optional connector `animated` field and any stored presentation sequence | **ADR required** (schema) |
| 3 | `feat/animated-connectors` | I-5 after ADR-0007 is accepted: canvas, SVG export, inspector toggle, MCP support | ADR-0007 |
| 4 | `feat/presentation-mode` | I-6 after ADR-0007 is accepted: full-screen step-through across views with smooth camera transitions | ADR-0007 if a sequence is persisted |

> All motion must respect `prefers-reduced-motion`.

---

## Inspired by Shaper (shaper.ui8.dev)

[Shaper](https://shaper.ui8.dev/) by UI8 is a browser tool for drawing shapes on a grid. Its main features are preset stamps, a symmetry toggle, one-key 2D→3D "clay" extrusion, stroke record/playback loops, and a minimal, tactile UI. The ideas below translate those concepts into isometric architecture diagramming.

| # | Idea | Shaper origin | Value | Effort | Gate |
|---|---|---|---|---|---|
| I-1 | Flat top-down ⇄ isometric view toggle | One-key 2D ⇄ 3D | High | M | **ADR required** (rendering) |
| I-2 | Elevated zones (zones as raised slabs) | Extrusion / clay volume | High | M | **ADR required** (schema) |
| I-3 | Pattern stamps (reusable sub-diagram fragments) | Preset stamps | High | S–M | Optional ADR if stamps become a stored format |
| I-4 | Array-duplicate and mirror selection | Symmetry toggle | Medium | S | None |
| I-5 | Animated connectors (flow direction) **— Next Up** | Record & playback loops | Medium | S | **ADR required** (optional schema field) |
| I-6 | Step-through presentation mode across views **— Next Up** | Record & playback loops | Medium | M | ADR required only if a sequence is persisted |
| I-7 | Tactile micro-interactions **— Next Up** | Overall UI feel | Medium | S | None |
| ✗ | GLB / 3D model export | GLB export | Rejected | — | Requires a heavy 3D runtime (three.js) and does not fit 2.5D diagrams |

### I-1: Flat ⇄ isometric view toggle
- One key (e.g. `Tab`) switches the canvas between a flat orthographic grid and the isometric projection.
- Dense layouts are easier to edit on a flat grid, while the isometric view stays the presentation and export format.
- `@fossflow/core` geometry is already pure, so this is mainly a projection swap in the canvas renderer and hit-testing. The diagram data stays unchanged.
- Open questions: should exports follow the active mode? How do icons render in flat mode (top-down glyph vs. upright)?

### I-2: Elevated zones
- Add an optional `elevation` (or `height`) to zones, rendered as a raised slab with visible side faces.
- Lets tiers (edge → app → data) or network layers stack visually, like a layer cake.
- Needs: v2 schema field, SVG exporter parity, layout engine awareness (nodes sit on top of the slab), and MCP tool support.

### I-3: Pattern stamps
- Drop a reusable fragment in one click, e.g. "LB + 3 replicas", "K8s cluster", "VPC + public/private subnets".
- Extends the existing view-level starter templates (`applyTemplateToView`) down to fragment level, placed relative to the cursor tile with collision avoidance.
- Users can save a selection as a custom stamp. The MCP server can expose stamps as a tool (`placeStamp`).

### I-4: Array-duplicate and mirror selection
- "Duplicate N times along iso X/Y with spacing S" for server racks, replica sets, and AZ copies.
- "Mirror selection" across an iso axis, for symmetric topologies (active/passive, multi-region).
- Builds on existing multi-select, duplicate, and collision-free align/distribute commands.

### I-5: Animated connectors
- Optional per-connector `animated` flag rendering flowing dashes in the connector's direction.
- Pure CSS `stroke-dashoffset` animation. Exported SVGs can embed it so animated diagrams work in docs and slides.
- Must respect `prefers-reduced-motion`.

### I-6: Presentation mode
- Full-screen step-through across views (or saved camera positions) with smooth pan/zoom transitions.
- Optional progressive reveal: elements appear in z-order or in a user-defined sequence.

### I-7: Tactile micro-interactions
- Ghost preview of the icon under the cursor while placing or dragging from the sidebar.
- Short snap pulse when an element lands on a tile, and hover highlight on drop and connect targets.
- Short tweened transitions for moves, undo/redo, and auto-layout results (all disabled under `prefers-reduced-motion`).

---

## Follow-ups from code review (2026-12-13)

- [x] **Connector drag uses a stale snapshot:** re-read the live connector (as well as zone and text-box metadata) from the store on each drag move, finish, and double-click so concurrent live-sync or MCP edits survive active drags.
- [x] **Escape-to-cancel drags:** added `rollbackTransaction` to the editor store and drag-cancel registration across canvas layers so pressing `Escape` mid-drag restores pre-drag state without polluting undo history.
- [x] **Split `IsometricCanvas.tsx`** into focused hooks (`useCanvasPointer`, `useCanvasContextMenu`, `useCanvasKeyboard`).
