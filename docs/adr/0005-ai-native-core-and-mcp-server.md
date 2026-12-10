# ADR-0005 AI-Native Core Model and Native MCP Server

- **Status:** Proposed
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

The maintainer wants this tool to be AI-native with a first-class MCP server so coding agents and AI workflows can create, inspect, validate, refine, and export isometric architecture diagrams directly.

Raw isometric diagram JSON is hostile to LLMs for three reasons:

1. LLMs struggle to compute non-overlapping 2D isometric tile coordinates by hand.
2. Bundling hundreds of icon definitions and base64 strings inside every diagram JSON wastes thousands of tokens.
3. Without live synchronization, AI edits require manual JSON export/import round-trips to inspect visually.

## Options Considered

1. **Option A (Recommended) - Semantic Core API + Native TypeScript MCP Server (`stdio` and Streamable HTTP) + Live WebSocket Canvas Sync + Compact Authoring Format**
   - Pros: Reuses `fossflow-core` directly (single Zod schema + validation + layout engine), supports both local CLI/IDE agents (`stdio`) and self-hosted remote agents (Streamable HTTP), separates icon catalog references from diagram documents to save tokens, and renders AI edits live in the open browser tab.
   - Cons: Requires designing a clean semantic layout engine in `fossflow-core`.
2. **Option B - File-only MCP server editing raw JSON files on disk**
   - Pros: Simpler to build initially.
   - Cons: Poor UX (no live preview, LLMs still misplace coordinates, high token bloat).

## Decision

Adopt **Option A**:

### 1. Token-Efficient, AI-Friendly Document Model (`fossflow-core`)

- Keep diagrams clean and self-contained without embedding the entire built-in icon catalog on every save (reference built-in icons by stable ID like `aws:ec2` or `core:server`; embed only custom imported assets or reference them by server asset ID).
- Auto-export a versioned **JSON Schema** from Zod v4 schemas so any LLM or validator can consume the exact contract.
- Provide a deterministic **semantic layout engine** so callers can either specify explicit tile coordinates or express intent:
  - `placeInZone(zoneId, nodeId)`
  - `placeRelativeTo(anchorNodeId, direction, gap)`
  - `autoLayout(viewId, strategy)` (layered flow / zone-grouped grid packing with zero tile collisions)
- Optionally support a concise human/LLM-readable **YAML/text DSL** that compiles losslessly to the JSON document model.

### 2. Native MCP Server (`packages/fossflow-mcp`)

Expose focused, well-typed MCP tools and resources:

- **Resources:** `diagram://{id}` (clean JSON summary without base64 bloat), `diagram://{id}/svg` (rendered vector preview), `icons://catalog` (searchable icon metadata).
- **Tools:**
  - `list_diagrams`, `get_diagram`, `create_diagram`, `delete_diagram`
  - `search_icons` (query by keyword/category so agents pick valid icon IDs instead of hallucinating)
  - `upsert_zone` (create/resize semantic zones/rectangles with labels)
  - `upsert_node` (explicit tile or semantic placement inside a zone / relative to another node)
  - `connect_nodes` (source, target, label, style, direction, optional waypoints)
  - `remove_elements` (nodes, connectors, zones, text boxes)
  - `auto_layout` (arrange nodes/zones cleanly without overlap)
  - `validate_diagram` (returns structured Zod + referential integrity issues)
  - `export_svg` (returns clean SVG directly from `fossflow-core`)
- **Transports:**
  - `stdio` mode for local desktop/CLI coding agents (Claude Code, Cursor, Antigravity, etc.), operating on either a local workspace directory or connected to a running `fossflow-server`.
  - Streamable HTTP (`/mcp`) hosted natively by `fossflow-server` (protected by Bearer token when configured) for remote/self-hosted setups.

### 3. Live Canvas Sync

- When an MCP tool mutates a diagram hosted by `fossflow-server`, the server persists atomically and broadcasts the patch/version over WebSocket so any open browser session updates live in real time.

## Consequences

- AI agents can build and iteratively refine clean, non-overlapping isometric architecture diagrams using minimal tokens and see immediate visual feedback.
- Keeping layout and SVG generation in `fossflow-core` guarantees identical output across UI, CLI, and MCP.

## Verification

- Integration tests exercise every MCP tool end-to-end (create diagram -> search icons -> create zones -> place nodes semantically -> connect -> auto-layout -> validate -> export valid SVG).
- Live-sync integration test confirms a mutation via MCP arrives over WebSocket to a subscribed client with matching revision ID.
