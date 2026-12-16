# ADR-0009 Unified Left Workspace Panel and Floating HUD Visual Language

- **Status:** Accepted
- **Date:** 2026-12-16
- **Decision Makers:** Maintainer

## Context

The studio shell built under [ADR-0004](./0004-ui-ux-and-canvas-remap.md) currently splits left-side workspace controls across two separate floating containers:

1. `CollapsibleSidebar` (`248px` expanded / `60px` collapsed), styled like a SaaS navigation sidebar.
2. `SidebarDrawer` (`296px`), rendered alongside the sidebar whenever a panel such as `Icons & Assets` or `Layers` is open.

In day-to-day diagramming, this dual-sidebar layout introduces several UX and visual issues:

- **Excessive horizontal footprint:** When expanded with a drawer open, the two sidebars plus gaps consume `~564px` on the left, pushing `ViewTabsBar` to `left-[576px]` (floating awkwardly near the middle of the canvas) and leaving minimal canvas space on laptop viewports or browsers with vertical tabs.
- **Visual dead space and competing containers:** More than half of the `248px` primary sidebar is empty vertical space, and rendering two identical bordered `rounded-2xl` cards side-by-side makes the workspace read as two competing sidebars rather than one cohesive studio surface.
- **Flat hierarchy between frequent and occasional tools:** High-frequency canvas companions (`Icons & Assets`, `Layers`, `Auto-Layout & AI`) share the same permanent navigation weight as low-frequency task screens (`Diagrams`, `Import / Export`, `Settings`, `Shortcuts`, `Validation`).
- **Minor visual inconsistencies across HUD surfaces:** Floating pills (`ViewTabsBar`, `FloatingToolDock`, `MultiSelectBar`, `ZoomPill`) use `bg-[var(--surface-rail)]/95 backdrop-blur-md` and mixed bottom insets (`bottom-4` vs `bottom-3`), while `RightInspector` and the sidebars use opaque `bg-[var(--surface-rail)]`, and `ModalDialog` lacks a consistent header close button.

## Options Considered

1. **Option A (Recommended) — Single Unified Left Panel (Figma UI3 Pattern) + Standardized Floating HUD Language**
   - Pros: Cuts left-side chrome roughly in half (`564px` -> `276px` expanded, matching `RightInspector` width for visual symmetry; collapses to a compact top-left header pill freeing 100% of the left canvas edge). Eliminates empty dead space completely, gives task-focused views (`Diagrams`, `Import / Export`, `Settings`) roomy centered modals, keeps live `Validation` issues in a non-blocking popover so clicks select canvas elements directly, and brings every HUD surface onto one consistent glass-island visual language with zero new dependencies (`radix-ui` already ships `DropdownMenu`, `Popover`, and `Dialog`).
   - Cons: Moves `Diagrams`, `Import / Export`, and `Settings` out of top-level sidebar rows into the Brand App Menu (`Logo ▾`), header actions, and `⌘K` Command Palette (requires updating shell unit and Playwright E2E selectors).
2. **Option B — Slim Fused Icon Rail (`52px`) + Docked Panel (`288px`) (Canva / VS Code Pattern)**
   - Pros: Keeps all 7 sections 1-click accessible and reduces left width to `~340px`.
   - Cons: Still wider than Option A, keeps low-frequency utilities permanently mounted in primary chrome, and still forces `Import / Export` and `Diagrams` into a narrow column.
3. **Option C — Auto-Collapse Existing Primary Sidebar When a Drawer Opens**
   - Pros: Minimal diff.
   - Cons: Preserves two separate containers, layout jumping when toggling panels, and narrow utility drawers.

## Decision

Adopt **Option A**: replace the dual-sidebar architecture (`CollapsibleSidebar` + `SidebarDrawer`) with a single unified `WorkspacePanel` and harmonize the floating HUD visual language across `packages/fossflow-app`.

1. **Unified Left Workspace Panel (`WorkspacePanel`, `w-[276px]`):**
   - **Expanded (`fixed left-3 top-3 bottom-3 w-[276px]`):**
     - **Header:** Brand mark + chevron button opening a Radix `DropdownMenu` (**App Menu** with *Diagrams & Templates*, *Import / Export*, *Save Diagram*, *Command Palette*, *Validation*, *Settings*, and *Keyboard Shortcuts*), inline-editable **Diagram Title**, and **Collapse panel** button (`⌘\` / `Ctrl+\`).
     - **Segmented Tab Bar:** Switches in-place between the three active canvas companions — **`Icons`** (default), **`Layers`**, and **`AI`** (Auto-Layout & AI) — using the shared segmented-control token pattern (`rounded-xl bg-[var(--surface-subtle)] p-1`).
     - **Scrollable Body:** Renders `IconsPanel`, `LayersPanel`, or `AiLayoutPanel` directly inside the single panel.
     - **Compact Footer:** Sync status indicator (`dot` + label + `rev #N` + modified indicator), **Validation** button with live issue count badge opening a non-blocking Radix `Popover` containing `ValidationPanel`, **`⌘K`** command palette button, and **Save** button.
   - **Collapsed (`fixed left-3 top-3 w-[228px]` floating header pill):**
     - Renders only the compact header pill (`[Logo ▾] Diagram Title [Expand]`), freeing the entire left canvas edge while keeping the App Menu and title editing immediately accessible.
2. **Task-Focused Modals & Non-Blocking Diagnostics:**
   - Open `Diagrams` (`DiagramsPanel`), `Import / Export` (`ImportExportPanel`), and `Settings` (`SettingsPanel`) in centered `ModalDialog` overlays (matching `ShortcutsDialog`) with responsive widths (`max-w-xl`, `max-w-lg`, `max-w-md`) and a consistent header close button.
   - Open `Validation` (`ValidationPanel`) in a non-blocking Radix `Popover` anchored to the footer validation button (or header pill when collapsed) so clicking an issue selects the element directly on the canvas.
   - Expose all panel tabs, modals, Validation, and left-panel collapse toggle in `CommandPalette` (`⌘K`).
3. **Consistent Visual Language Across the Entire App:**
   - **Shared Floating Surface Token:** Standardize `WorkspacePanel`, `RightInspector`, `ViewTabsBar`, `FloatingToolDock`, `MultiSelectBar`, `ZoomPill`, `PresentationOverlay`, `DropdownMenu`, `Popover`, and `ModalDialog` on the same floating glass-island styling (`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-rail)]/95 shadow-2xl backdrop-blur-md`).
   - **Symmetric Widths & Uniform `12px` Perimeter Rhythm:** Match `WorkspacePanel` (`276px`) with `RightInspector` (`276px`), align outer HUD margins uniformly to `12px` (`top-3`, `bottom-3`, `left-3`, `right-3`), and position `ViewTabsBar` cleanly at `left-[300px]` (expanded) or `left-[252px]` (collapsed) with `12px` gap.
   - **Shared UI Primitives:** Add `DropdownMenu`, `Popover`, and an updated close-button `ModalDialog` in `packages/fossflow-app/src/components/ui/primitives.tsx` using the existing `radix-ui` dependency.
4. **Store & Keyboard Simplification:**
   - Replace `activePanel: SidebarSection | null` with clean typed state for the left panel tab (`leftPanelTab: 'icons' | 'layers' | 'ai'`), active modal (`activeModal: 'diagrams' | 'io' | 'settings' | 'shortcuts' | null`), and validation popover (`validationOpen: boolean`), while preserving persisted `settings.sidebarCollapsed`.
   - Bind `⌘\` / `Ctrl+\` to toggle left panel collapse and document it in `ShortcutsDialog`.

## Consequences

- Reclaims `~288px` of horizontal canvas width when expanded (`564px` -> `276px`) and `100%` of the left canvas edge when collapsed.
- Establishes a single, cohesive Figma-grade floating HUD visual language across left panel, right inspector, top view tabs, bottom dock, zoom pill, menus, popovers, and modals.
- Requires updating `uiShell.test.tsx`, `canvasUx.test.tsx`, `e2e/canvas-smoke.spec.ts`, and `e2e/canvas-ux.spec.ts` to reflect the unified panel, App Menu, and modal dialogs.
- No changes to the v2 diagram schema, `@fossflow/core`, `@fossflow/server`, or `@fossflow/mcp`.

## Verification

- Unit and integration tests (`npm test`) verify panel tab switching (`Icons`, `Layers`, `AI`), collapse/expand pill transitions (`data-collapsed` and `⌘\`), App Menu modal triggers (`Diagrams`, `Import / Export`, `Settings`, `Shortcuts`), non-blocking `Validation` popover click-to-select, inline title editing, and `ViewTabsBar` left-offset calculation.
- Playwright E2E tests (`npm run test:e2e`) verify the full collapse/expand flow, `Diagrams` modal template application, and `Import / Export` modal SVG/PNG clipboard copy.
- Quality gates pass: `npm run check`, `npm test`, `npm run build`, and `npm run check:licenses`.
