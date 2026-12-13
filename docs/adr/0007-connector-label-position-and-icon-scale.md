# ADR-0007 Connector Label Position and Icon Scaling

- **Status:** Proposed
- **Date:** 2026-12-13
- **Decision Makers:** Maintainer

## Context

Three practical layout polish needs surfaced during real diagram authoring:

1. **Overlapping connector labels:** Connector labels (`connector.description`) are currently pinned to the exact geometric midpoint (`0.5`) of the routed polyline. When multiple connectors cross or run parallel near the center, labels collide with each other or nearby nodes.
2. **Inconsistent icon sizing across packs:** Built-in `core:*` isometric SVGs, optional packs (`cloud-native-isometric`, `simple-icons-infra`, `open-tech-logos`), Iconify imports, and user uploads have different intrinsic viewBoxes and padding, causing icons from mixed sources to look disproportionate next to each other.
3. **Subtle viewport grid fade (no schema impact):** Gently fading the isometric canvas grid toward the viewport corners improves visual focus without affecting exported SVGs/PNGs. This is a pure browser renderer tweak in `CanvasGrid.tsx` and does not require schema changes.

Items 1 and 2 add optional fields to the public FossFLOW v2 diagram schema (`diagramDocumentSchema` and `schemas/diagram.v2.schema.json`), so they require an accepted ADR before implementation.

## Options Considered

### Connector Label Position

1. **Option A (Recommended) — Normalized arc-length position (`Connector.labelPosition: 0..1`, default `0.5`)**
   - Pros: Simple, resolution-independent fraction along the routed polyline (`0` = start, `0.5` = midpoint, `1` = end); works naturally with a single inspector slider (`10%`–`90%` or `5%`–`95%` plus `Reset`); survives node drags, waypoint edits, and re-routing cleanly; trivial parity between live canvas (`ConnectorLayer`) and headless SVG export (`exportDiagramToSvg`).
   - Cons: Does not add perpendicular offset off the line (can be added later only if ever needed).
2. **Option B — World-pixel `{ x, y }` label offset**
   - Pros: Arbitrary 2D placement.
   - Cons: Breaks whenever endpoints move or routes recalculate, adds unnecessary UI complexity instead of a single slider.

### Icon Scaling Scope

1. **Option A — Per-node scale only (`ViewNode.iconScale`)**
   - Pros: Works on every icon (`core:*`, pack icons, and custom uploads) and allows emphasizing individual hero nodes.
   - Cons: Fixing an oversized icon from an external pack requires adjusting every node that uses it one by one.
2. **Option B — Per-icon scale only (`CustomIcon.scale`)**
   - Pros: Adjusting an imported/pack icon once fixes every node using it across the diagram (mirroring `CustomIcon.isIsometric`).
   - Cons: Cannot scale built-in `core:*` icons or resize a single node instance independently.
3. **Option C (Recommended) — Per-icon baseline (`CustomIcon.scale`) + per-node override (`ViewNode.iconScale`)**
   - Pros: Best of both worlds. `CustomIcon.scale` normalizes mismatched pack icons diagram-wide; `ViewNode.iconScale` lets any node (including `core:*` icons) scale independently. Effective render scale is `(customIcon.scale ?? 1) * (viewNode.iconScale ?? 1)`, clamped to `[0.4, 2.5]`. The Right Inspector presents a single **Icon Scale** slider (`50%`–`200%`, step `5%`, with `Reset`) and, for custom/pack icons, a one-click **"Apply to all"** button that moves the scale onto `CustomIcon.scale`.
   - Cons: Slightly more logic than a single field, though both fields are optional and default to `1`.

## Decision

Adopt **Option A** for connector label positioning and **Option C** for icon scaling, keeping `schemaVersion: "2.0"` backwards-compatible (all new fields are optional):

1. **Schema (`@fossflow/core`):**
   - `connectorSchema`: add `labelPosition: z.number().min(0).max(1).optional()` (default behavior: `0.5` when omitted).
   - `viewNodeSchema`: add `iconScale: z.number().min(0.4).max(2.5).optional()` (default behavior: `1` when omitted).
   - `customIconSchema`: add `scale: z.number().min(0.4).max(2.5).optional()` (default behavior: `1` when omitted).
   - Regenerate `schemas/diagram.v2.schema.json` via `npm run generate:schema`.
2. **Commands, SVG Export, and MCP (`@fossflow/core`, `@fossflow/mcp`):**
   - Support `labelPosition` on `connectNodes` and `iconScale` on `upsertNode` (and `scale` on `upsertCustomIcon`).
   - Add a shared arc-length helper (`getPolylinePointAt(points, t)`) used identically by live canvas (`ConnectorLayer`) and `exportDiagramToSvg`.
   - Scale icon artwork cleanly around the tile anchor in `NodeIconVisual`, `PlacementGhost`, and `exportDiagramToSvg`, adjusting default label spacing so enlarged icons do not collide with their own label pills.
   - Expose optional `labelPosition` on MCP `connect_nodes` and `iconScale` on MCP `upsert_node`.
3. **Studio UI (`fossflow-app`):**
   - **Connector inspector:** `Label Position` slider (`5%`–`95%`, step `5%`, shown with `Reset` button when non-default) wrapped in an undo transaction so sliding creates one undo step.
   - **Node inspector:** `Icon Scale` slider (`50%`–`200%`, step `5%`, with `Reset` and optional `Apply to all` for custom/pack icons) wrapped in an undo transaction.
   - **Canvas grid vignette:** Apply a radial SVG `<mask>` in `CanvasGrid.tsx` that gently softens the grid toward the viewport corners without fading it out completely and without affecting exported SVGs/PNGs.

## Consequences

- Existing v2 diagrams load unchanged because every new field is optional and defaults to current behavior (`0.5` and `1.0`).
- Live canvas and exported SVG/PNG outputs remain 1:1 aligned for both connector labels and scaled icons.
- Grid corner fade remains strictly a viewport presentation polish and never leaks into exports.

## Verification

- `npm run generate:schema` updates `schemas/diagram.v2.schema.json` cleanly.
- Core unit tests verify schema bounds, `getPolylinePointAt` arc-length math, command execution, and SVG export parity for `labelPosition` and `iconScale` / `CustomIcon.scale`.
- App integration and Playwright E2E tests verify the Connector `Label Position` slider, Node `Icon Scale` slider (including undo transaction), and `CanvasGrid` radial mask (absent from exported SVG).
- Full quality gates pass (`npm run check`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run check:licenses`).
