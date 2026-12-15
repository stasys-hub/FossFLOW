# ADR-0008 Animated Connectors and Step-Through Presentation Mode

- **Status:** Accepted
- **Date:** 2026-12-15
- **Decision Makers:** Maintainer

## Context

Phase 8 schedules two high-impact storytelling capabilities for architecture diagrams (tracked as I-5 and I-6 in [IDEAS.md](../IDEAS.md)):

1. **Animated Connectors (I-5):** Static arrows indicate topology, but data pipelines, request/response flows, and event streams are much easier to read when active connections show directional motion along the connector path. Because per-connector animation is part of the diagram definition, it requires an optional field on the public v2 diagram schema (`connectorSchema` and `schemas/diagram.v2.schema.json`), full SVG export parity, inspector controls, and MCP support.
2. **Step-Through Presentation Mode (I-6):** Architecture reviews and stakeholder demos benefit from a distraction-free, full-screen presentation view that steps cleanly across diagram views (with optional progressive reveal of zones, depth-sorted nodes, connectors, and annotations) and smooth camera transitions, without requiring any external SaaS presentation tool.

Both features must respect `prefers-reduced-motion` and preserve full backwards compatibility with `schemaVersion: "2.0"`.

## Options Considered

### Animated Connectors

1. **Option A (Recommended) — Optional `Connector.animated: boolean` with pure CSS `stroke-dashoffset` flow**
   - Pros: Minimal backwards-compatible v2 schema addition (`animated?: boolean`, omitted/false by default); zero JavaScript animation loops (runs on the browser compositor at 60–120fps); works natively inside standalone exported SVGs via an embedded `<style>` block (emitted only when animated connectors are present); trivially respects `@media (prefers-reduced-motion: reduce)`.
   - Cons: Uses a fixed dash cadence (`32px` cycle) rather than custom speed/color-pulse parameters (can be extended later only if needed).
2. **Option B — SMIL `<animate>` or requestAnimationFrame particle dots**
   - Pros: Arbitrary particle shapes.
   - Cons: SMIL is inconsistently supported and awkward to disable with `prefers-reduced-motion`; `requestAnimationFrame` adds continuous JS CPU cost and cannot run in standalone static SVG files.

### Step-Through Presentation Mode

1. **Option A (Recommended) — Zero-schema presentation runner over existing `document.views` with optional progressive z-order reveal**
   - Pros: Works immediately on every existing single-view and multi-view diagram without adding persistence bloat or requiring manual slide authoring; hides editor chrome cleanly; supports keyboard navigation (`ArrowRight`/`Space`, `ArrowLeft`, `Home`, `End`, `R` for progressive reveal, `F` to fit, `Escape` to exit), optional browser Fullscreen API, auto-advance playback, and smooth CSS camera transitions when switching views.
   - Cons: Custom hand-authored reveal orders beyond view order + z-order are deferred until needed.
2. **Option B — Persist a separate `presentation.slides[]` schema array on `DiagramDocument`**
   - Pros: Enables arbitrary custom camera keyframes per slide.
   - Cons: Adds schema/command/MCP surface area and authoring overhead when multi-view tabs already model diagram chapters cleanly.

## Decision

Adopt **Option A** for both animated connectors and step-through presentation mode:

1. **Schema & Core (`@fossflow/core`):**
   - Add `animated: z.boolean().optional()` to `connectorSchema` (`schemaVersion: "2.0"` remains backwards-compatible).
   - Add optional `animated?: boolean` to the `connectNodes` command and preserve it during view duplication (`cloneViewContents`).
   - Regenerate `schemas/diagram.v2.schema.json` via `npm run generate:schema`.
   - In `exportDiagramToSvg`, render animated connectors with directional `stroke-dashoffset` flow (matching `FORWARD`, `BACKWARD`, `BIDIRECTIONAL`, and `NONE`, with a subtle solid track + flowing dash overlay for `SOLID` connectors) and emit a scoped `<style>` block with `@media (prefers-reduced-motion: reduce)` only when at least one connector in the exported view is animated.
2. **MCP Server (`@fossflow/mcp`):**
   - Expose optional `animated: z.boolean().optional()` on the `connect_nodes` tool and document it in `docs/AI_AND_MCP.md` and `skills/fossflow-architect/SKILL.md`.
3. **Studio UI (`fossflow-app`):**
   - Render animated flow dashes in `ConnectorLayer.tsx` using pure CSS `@keyframes` in `index.css` (disabled under `prefers-reduced-motion: reduce`) and add an **Animated Flow** toggle in `RightInspector.tsx`.
   - Add a `presentation` state slice and actions (`enterPresentation`, `exitPresentation`, `nextPresentationStep`, `prevPresentationStep`, `setPresentationStep`, `togglePresentationReveal`) to `editorStore.ts`, restoring the pre-presentation view and viewport on exit.
   - Add a distraction-free `PresentationBar` overlay with view title/description, step counter, previous/next controls, progressive reveal toggle (Zones → depth-sorted Nodes + ready Connectors → TextBoxes), auto-play toggle, fit-to-screen, fullscreen toggle, and exit button, plus entry points in `ViewTabsBar`, `CommandPalette`, and `Shift+P`.

## Consequences

- Existing v2 diagrams load unchanged because `Connector.animated` is optional and presentation mode requires no schema changes.
- Exported SVGs with animated connectors animate directly in browsers, documentation sites, and slides without JavaScript, while static diagrams emit identical SVG markup with no extra `<style>` overhead.
- All connector flow motion, reveal transitions, and presentation camera transitions respect `prefers-reduced-motion: reduce`.

## Verification

- `npm run generate:schema` updates `schemas/diagram.v2.schema.json` with `animated` on connectors.
- Core unit tests verify `animated` schema parsing, `connectNodes` / view duplication preservation, and SVG export parity (embedded `<style>`, `prefers-reduced-motion`, direction classes, and zero style overhead for static diagrams).
- MCP integration tests verify `connect_nodes` persists `animated: true`.
- App store, canvas, and shell tests verify the Connector `Animated Flow` inspector toggle, live animated SVG classes, presentation mode entry/exit, view stepping, progressive reveal ordering, and keyboard navigation.
- Full quality gates pass (`npm run check`, `npm test`, `npm run build`, `npm run check:licenses`).
