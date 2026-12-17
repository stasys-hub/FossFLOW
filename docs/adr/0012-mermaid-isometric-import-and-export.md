# ADR-0012 Mermaid Isometric Importer and Exporter

- **Status:** Proposed
- **Date:** 2026-12-17
- **Decision Makers:** Maintainer

## Context

Mermaid is the most widely adopted text-based diagram format across GitHub READMEs, RFCs, pull requests, technical wikis, and AI/LLM outputs. Developers frequently have an existing Mermaid architecture diagram in Markdown and want to bring it into FossFLOW as a crisp, editable 2.5D isometric architecture diagram — and conversely export a FossFLOW view back to Mermaid for pull-request diffs or Markdown documentation.

Naively projecting a flat 2D Mermaid SVG onto an isometric plane produces stretched, low-legibility graphics that cannot be edited as native FossFLOW nodes, zones, or routed connectors. However, **semantically parsing** graph-oriented Mermaid dialects into FossFLOW's existing `InfraGraph` intermediate representation (`ADR-0011`) lets us reconstruct clean isometric icons, zones, and A*-routed connectors with zero browser DOM dependencies.

This introduces architectural decisions around supported Mermaid dialects, dependency weight, security (HTML labels and `click` directives), layout mapping, and optional Mermaid export.

## Options Considered

1. **Option A (Recommended) — Zero-Dependency Semantic Mermaid Parser Feeding `InfraGraph` + Pure Mermaid Exporter in `@fossflow/core`**
   - Pros:
     - **True isometric quality:** Produces real editable FossFLOW nodes (with semantic 2.5D icons), isometric zones, and A*-routed connectors rather than skewed flat SVGs.
     - **Zero new dependencies & zero DOM:** Runs identically in the browser (`fossflow-app`), static GitHub Pages builds, Node server, and `@fossflow/mcp` without bundling the multi-megabyte `mermaid` + D3 runtime.
     - **Reuses `ADR-0011` infrastructure:** Plugs directly into `InfraGraph`, `inferInfraIcon()`, `autoLayout()`, `ImportExportPanel`, and `import_infrastructure` MCP tooling.
     - **Safe by construction:** Never evaluates scripts, never executes `click` URLs, and strips raw HTML tags from labels.
   - Cons:
     - Custom parser supports the high-value architecture/graph subset rather than every esoteric Mermaid syntax edge case or 2D-only diagram type (`sequenceDiagram`, `gantt`, `erDiagram`).
2. **Option B — Bundle Upstream `mermaid` npm Package and Skew Rendered SVG**
   - Pros: Supports all Mermaid syntax out of the box.
   - Cons: Adds several megabytes of runtime dependencies + DOM requirement (breaking zero-DOM `@fossflow/core` and MCP), creates non-editable raster/SVG output, and looks visually distorted in isometric projection.
3. **Option C — LLM-Only Conversion via MCP**
   - Pros: Handles arbitrary syntax via prompting.
   - Cons: Non-deterministic, slow, requires an active LLM session, and unavailable when pasting Mermaid directly into the Studio UI.

## Decision

Adopt **Option A**: add a zero-dependency semantic Mermaid importer (`packages/fossflow-core/src/importers/mermaid.ts`) plugged into the existing `InfraGraph` pipeline, plus a pure Mermaid exporter (`packages/fossflow-core/src/exporters/mermaid.ts` or `packages/fossflow-core/src/mermaidExport.ts`) for exporting any FossFLOW view back to Markdown-ready Mermaid text.

### 1. Supported Mermaid Dialects (Isometric Projection)

The parser automatically strips optional Markdown code fences (` ```mermaid ... ``` `) and ignores comments (`%% ...`) and visual CSS directives (`classDef`, `class`, `style`, `linkStyle`, `click`).

#### A. `flowchart` / `graph` (`LR`, `RL`, `TD`, `TB`, `BT`)
- **Zones:** `subgraph id [Title] ... end` blocks map to isometric zones. Nested subgraphs are flattened safely while keeping member nodes grouped cleanly and emitting an informational warning if deeply nested.
- **Nodes & Shape-to-Icon Mapping:** Node shape syntax provides strong semantic cues layered with `inferInfraIcon()` keyword matching:
  - Cylinder `[(Label)]` → `core:database`
  - Circle `((Label))` / Double circle `(((Label)))` → `core:queue` (or keyword override such as `core:network`)
  - Diamond `{Label}` / Hexagon `{{Label}}` → `core:load-balancer` / `core:gateway`
  - Subroutine `[[Label]]` → `core:worker` / `core:function`
  - Stadium `([Label])` / Parallelogram `[/Label/]` → `core:browser` / `core:user`
  - Box `[Label]` / Rounded `(Label)` → `inferInfraIcon()` keyword match (e.g. Redis, Kafka, Nginx, Auth, API), falling back to `core:server`
- **Connectors:**
  - `-->` / `-- label -->` / `-->|label|` → `SOLID`, `FORWARD`
  - `-.->` / `-. label .->` → `DASHED`, `FORWARD`
  - `==>` / `== label ==>` → `SOLID`, `FORWARD`, `animated: true` (highlighted primary path)
  - `<-->` / `<-.->` / `<==>` → `BIDIRECTIONAL`
  - `---` / `-.-` → `NONE`
  - Supports chained edges (`A --> B --> C`) and fan-out/fan-in (`A & B --> C`).

#### B. `architecture-beta`
- **Zones:** `group id(icon)[Title]` → Zones.
- **Nodes:** `service id(icon)[Title] in groupId` → Nodes with direct icon mapping (`database` → `core:database`, `disk` → `core:storage`, `internet` → `core:browser`, `cloud` → `core:network`, `server` → `core:server`, plus `inferInfraIcon()` refinement). `junction id` maps to a compact `core:network` node.
- **Connectors:** `src:SIDE -- SIDE:dst` and directional variants (`L--R`, `T-->B`, `<-->`) map to typed connectors.

#### C. `C4Context` / `C4Container` / `C4Component`
- **Zones:** `Enterprise_Boundary`, `System_Boundary`, `Container_Boundary`, and `Boundary` → Zones.
- **Nodes:**
  - `Person` / `Person_Ext` → `core:user`
  - `ContainerDb` / `ContainerDb_Ext` / `SystemDb` → `core:database`
  - `ContainerQueue` / `ContainerQueue_Ext` / `SystemQueue` → `core:queue`
  - `System`, `Container`, `Component` (and `*_Ext`) → `inferInfraIcon()` using label + technology string; description preserves technology & summary text.
- **Connectors:** `Rel`, `Rel_U`, `Rel_D`, `Rel_L`, `Rel_R`, and `BiRel` map to `FORWARD` or `BIDIRECTIONAL` connectors labeled with `label` (and optional technology).

#### D. Unsupported 2D-Only Diagram Types
- `sequenceDiagram`, `gantt`, `pie`, `erDiagram`, `classDiagram`, `gitGraph`, `mindmap`, `timeline`, and `quadrantChart` rely on 2D time axes or tabular UML layouts that degrade in isometric projection.
- Attempting to import them fails cleanly with a descriptive error naming the detected diagram type and explaining that isometric projection supports `flowchart`/`graph`, `architecture-beta`, and `C4*`.

### 2. Mermaid Export (`exportDiagramToMermaid`)

Provide a pure, zero-DOM exporter in `@fossflow/core`:
- Exports a selected view (defaulting to the active/first view) into clean `flowchart LR` (default) or `architecture-beta` syntax.
- Maps zones containing nodes into `subgraph` (or `group`) blocks, maps core icon categories back to idiomatic Mermaid shapes (e.g. `core:database` → `[(Name)]`, `core:queue` → `((Name))`), and preserves connector labels, dashed styles, and bidirectionality.
- Safely escapes quotes, brackets, and newlines so exported Mermaid always parses cleanly in GitHub Markdown and Mermaid Live.

### 3. Security and Resource Guards

- **Resource caps:** Enforce existing `MAX_INFRA_IMPORT_BYTES` (`1 MiB`) and `MAX_INFRA_NODES` (`200`), plus a maximum edge count (`500`) and brace/subgraph nesting cap (`10`).
- **HTML & XSS sanitization:** Mermaid labels often include `<br/>` or inline formatting (`<b>API</b>`). Convert `<br>` / `<br/>` into clean spaces/newlines, strip all other HTML tags, and decode only basic safe entities (`&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`). Never preserve raw HTML or `javascript:` links from `click` directives.
- **Zero code execution:** Pure line/token scanner; never invokes `eval`, regex backtracking traps, or external tools.

### 4. Studio UI and MCP Integration

- **Studio Import / Export Modal (`ImportExportPanel.tsx`):**
  - Accept `.mmd` and `.mermaid` files in the Import dropzone and auto-detect pasted Mermaid (including Markdown ` ```mermaid ` blocks) with live format badge (`Detected Mermaid Flowchart · 6 nodes · 2 zones · 7 connectors`).
  - Add a **Copy Mermaid** / **Download `.mmd`** option in the **Export & JSON** tab alongside SVG, PNG, and JSON.
- **MCP Server (`@fossflow/mcp`):**
  - Extend `import_infrastructure` `format` enum with `'mermaid'` (and `'auto'` detection).
  - Optionally expose Mermaid output format via `export_mermaid` (or `export_svg` companion) so AI agents can sync diagrams to Markdown docs.

## Consequences

- **Positive:**
  - Unlocks instant migration of thousands of existing GitHub README and LLM-generated Mermaid diagrams into editable 2.5D isometric diagrams.
  - Zero new runtime dependencies (`ADR-0002` compliant) and full browser + Node + MCP compatibility.
  - Adds Markdown/PR round-trip capability via Mermaid export.
- **Tradeoffs & Risks:**
  - Exotic Mermaid flowchart edge cases (e.g. deeply customized HTML tables inside nodes, FontAwesome `fa:` icons, or experimental v11 shape tokens `@{ shape: ... }`) may fall back to standard nodes/labels and should be handled gracefully rather than throwing.
  - Auto-layout chooses an isometric grid layout rather than trying to replicate Dagre's exact 2D pixel coordinates.

## Verification

- **Unit tests (`@fossflow/core`):**
  - `flowchart LR` / `graph TD` fixtures with subgraphs, all major node shapes, solid/dashed/thick/bidirectional/chained/fan-out edges, and Markdown code-fence stripping.
  - `architecture-beta` fixture with groups, services, icons, junctions, and directional edges.
  - `C4Container` fixture with boundaries, `Person`, `Container`, `ContainerDb`, `ContainerQueue`, and `Rel` / `BiRel`.
  - Security & resilience tests: `<script>` / `<img>` HTML tag stripping in labels, `click ... href "javascript:..."` ignored, `>1 MiB` input rejected, unsupported `sequenceDiagram` / `gantt` clear error message.
  - `exportDiagramToMermaid` tests verifying valid `flowchart LR` and `architecture-beta` output and round-trip re-import fidelity.
- **Integration & E2E tests:**
  - Studio Import modal auto-detecting pasted Mermaid and importing into canvas, plus Export tab generating Mermaid text.
  - MCP `import_infrastructure` test with Mermaid input.
- **Quality gates:** `npm run check`, `npm test`, `npm run build`, `npm run check:licenses`, and `npm run test:e2e`.
