# ADR-0013 Hierarchical Drill-Down Views (Zoom-In / Zoom-Out)

- **Status:** Accepted
- **Date:** 2026-12-17
- **Decision Makers:** Maintainer

## Context

FossFLOW v2 diagrams already support multiple views (`DiagramDocument.views`) sharing a unified item catalog (`DiagramDocument.items`). Today, all views are presented as flat sibling tabs with no structural relationship between them.

In real-world architecture communication (such as C4 System Context → Containers → Components, or Cluster Overview → Service Internals), architects want certain views to act as **zoom-in detail views** of a specific node or zone in a higher-level view, with intuitive visual affordances to dive in and zoom back out.

Because multi-views already exist in the v2 document model, we can deliver hierarchical drill-down views with minimal, backwards-compatible optional schema fields, zero new dependencies, and lightweight camera/CSS transitions.

## Options Considered

1. **Option A (Recommended) — Optional `linkedViewId` on `ViewNode`/`Zone` + Optional `parentViewId` on `DiagramView`**
   - Pros:
     - **100% backwards-compatible:** Existing v2 diagrams remain valid with zero migrations; flat diagrams render identically to today.
     - **Explicit hierarchy & links:** `linkedViewId` drives interactive canvas badges and double-click / context-menu / presentation drill-in, while `parentViewId` drives deterministic breadcrumb trails, sibling scoping in `ViewTabsBar`, and cycle validation.
     - **Cosmetic & fast transitions:** Switching between parent and child views triggers a lightweight ~240ms zoom-in / zoom-out visual transition (disabled under `prefers-reduced-motion`) and auto-fits the target view cleanly.
     - **AI / MCP native:** Existing `upsert_node`, `upsert_zone`, and `manage_view` MCP tools gain optional `linkedViewId` and `parentViewId` fields so agents can author multi-level C4 architectures directly.
   - Cons:
     - Requires referential cleanup on `removeView` (promoting child views and clearing stale `linkedViewId` pointers) and cycle validation in `validateDiagram`.
2. **Option B — Nested Sub-Documents Embedded Inside Nodes**
   - Pros: Strict tree structure by construction.
   - Cons: Breaks the flat `document.views` array, complicates shared `items`, presentation slide sequencing, and MCP view addressing.
3. **Option C — Pure Naming Convention (e.g., `Overview / Orders`) Without Schema Links**
   - Pros: Zero schema changes.
   - Cons: Fragile on view rename and cannot attach interactive zoom-in badges directly to specific nodes or zones on the canvas.

## Decision

Adopt **Option A**: add optional `linkedViewId` to `ViewNode` and `Zone` and optional `parentViewId` to `DiagramView`, backed by pure hierarchy helpers and validation in `@fossflow/core`, interactive drill-in/out UX in `fossflow-app`, and optional parameters on existing `@fossflow/mcp` tools.

### 1. Schema & Domain Model (`@fossflow/core`)

- `viewNodeSchema`: add `linkedViewId: z.string().min(1).optional()`.
- `zoneSchema`: add `linkedViewId: z.string().min(1).optional()`.
- `viewSchema`: add `parentViewId: z.string().min(1).optional()`.
- Add pure module `packages/fossflow-core/src/viewHierarchy.ts` exporting:
  - `getViewBreadcrumbs(views, viewId)` (cycle-safe root-to-leaf path)
  - `getChildViews(views, parentViewId)`
  - `getViewDepth(views, viewId)`
  - `wouldCreateViewCycle(views, viewId, candidateParentId)`
  - `inferViewTransitionDirection(views, fromViewId, toViewId)` (`'in' | 'out' | 'lateral'`)
- **Commands (`commands.ts`):**
  - `upsertNode` & `upsertZone`: accept optional `linkedViewId?: string | null` (`undefined` preserves existing links during moves/resizes/renames; `null` clears; non-empty string sets and rejects self-links to the current view).
  - `upsertView`: accept optional `parentViewId?: string | null` (`undefined` preserves existing parent; `null` clears; non-empty string sets after checking for missing parent or cycles).
  - `removeView`: automatically promotes orphaned child views to the deleted view's `parentViewId` (or root) and clears any `linkedViewId` pointing to the deleted view.
- **Validation (`validation.ts`):**
  - Report `MISSING_PARENT_VIEW` (error), `VIEW_HIERARCHY_CYCLE` (error), `MISSING_LINKED_VIEW` (error), and `SELF_LINKED_VIEW` (warning).

### 2. Studio UX & Canvas Interactions (`fossflow-app`)

- **Canvas Drill-In Badges:**
  - Nodes and zones with a valid `linkedViewId` render a crisp, non-intrusive zoom-in badge (interactive in both Edit Mode and Presentation Mode) showing the target view name on hover.
  - Clicking the badge — or double-clicking a linked node/zone in `select` mode, or clicking a linked element in Presentation Mode, or pressing `Enter` when a single linked element is selected — drills into the linked view.
  - Unlinked nodes/zones retain double-click inline rename unchanged.
- **Context Menu & Right Inspector:**
  - Right-click context menu on a single node/zone offers **Zoom into `<View>`** (when linked) or **Create Zoom-In View** (when unlinked).
  - `RightInspector` (`NodeInspector` and `ZoneInspector`) adds a **Zoom-In View** control allowing users to link/unlink an existing view, click **+ Create Zoom-In View** (atomically creating a child view named after the element, linking it, and zooming in), or click **Zoom Into View**.
- **Top `ViewTabsBar` Breadcrumbs & Zoom-Out:**
  - Flat diagrams (no `parentViewId`) look identical to today.
  - When viewing a child view, `ViewTabsBar` displays a **Zoom Out** button + clickable ancestor breadcrumb trail (`Overview › Services Mesh`) alongside tabs for the current hierarchy level, and parent tabs display a subtle child-view indicator badge.
  - Keyboard shortcut: `Alt+ArrowUp` (or `Backspace` when nothing is selected) zooms out to the parent view.
  - Scroll-out gesture: continuing to scroll/pinch out once already at minimum zoom (`25%`) triggers a smooth zoom-out back to the parent view (guarded by a short momentum cooldown so trackpad inertia never skips two levels at once).
- **Lightweight Zoom-In / Zoom-Out Transition:**
  - Drilling in plays a subtle 240ms zoom-in bloom + fade (`fossflow-view-zoom-in`) and auto-fits the entered view; zooming out plays a 240ms pull-back transition (`fossflow-view-zoom-out`). Both are disabled under `prefers-reduced-motion: reduce`.
- **Presentation Mode (`ADR-0008`):**
  - Stepping between parent and child views automatically applies the zoom-in/out transition.
  - The top-left `PresentationOverlay` header shows the breadcrumb hierarchy when presenting a nested view, and clicking a linked badge/element jumps directly into the detail view.

### 3. MCP Integration (`@fossflow/mcp`)

- Extend `upsert_node` and `upsert_zone` with optional `linkedViewId` (`string | null`).
- Extend `manage_view` (`action: 'upsert'`) with optional `parentViewId` (`string | null`).

## Consequences

- **Positive:**
  - Enables intuitive C4-style semantic zoom ("zoom in" to a node or zone, "zoom out" via breadcrumbs) using existing multi-view primitives.
  - Zero new dependencies and 100% backwards-compatible with existing v2 documents.
  - Seamlessly enhances Presentation Mode and AI/MCP diagram generation.
- **Tradeoffs & Risks:**
  - Double-clicking a *linked* node/zone drills into its detail view instead of opening inline rename; renaming a linked element remains one click away via right-click → **Rename** or the Right Inspector.

## Verification

- **Unit tests (`@fossflow/core`):** schema parsing, `viewHierarchy` helpers, cycle prevention, `upsertNode`/`upsertZone`/`upsertView` link preservation & clearing, `removeView` reference cleanup, and `validateDiagram` checks.
- **Integration tests (`fossflow-app` & `@fossflow/mcp`):** store drill-in/drill-out, atomic `createLinkedViewForNode`/`Zone` + undo/redo, `RightInspector` link & create controls, `ViewTabsBar` breadcrumbs & zoom-out, canvas drill-in badge interaction, and MCP hierarchical view creation.
- **Playwright E2E test:** create a zoom-in detail view from a node, verify breadcrumb navigation and zoom-out back to parent, verify canvas drill-in badge returns to child view.
- **Quality gates:** `npm run check`, `npm test`, `npm run build`, `npm run check:licenses`, and `npm run test:e2e`.
