# Implementation Plan

Phased roadmap for turning this fork into a clean, well-tested, self-hostable, AI-native isometric diagramming platform.

Every phase is gated on approval of its corresponding ADR(s) in [docs/adr/README.md](./adr/README.md), implemented on dedicated feature branches, and merged to `main` only after all CI quality gates pass.

---

## Phase 0 - Engineering Foundations and Governance (Current Branch: `chore/engineering-foundations`)

**Goal:** Establish standards, decision gatekeeping, default branch `main`, and baseline documentation.

- [x] Author `AGENTS.md` with KISS/SOLID rules, TSDoc/comment standards, branching, and ADR gatekeeping.
- [x] Author `docs/adr/README.md`, ADR template, and initial 5 proposed ADRs (`ADR-0001` through `ADR-0005`).
- [x] Author this implementation plan (`docs/IMPLEMENTATION_PLAN.md`).
- [ ] Maintainer reviews and marks `ADR-0001` through `ADR-0005` as `Accepted` (or requests edits).
- [ ] Switch GitHub default branch from `master` to `main` and enable PR + CI branch protection.

**Exit criteria:** `AGENTS.md` and approved ADRs merged to `main`.

---

## Phase 1 - Tooling, CI/CD, and Dependency/License Cleanup (`ADR-0001`, `ADR-0002`)

**Branches:** `chore/biome-vitest-ci`, `chore/prune-deps-and-licenses`

**Goal:** Modernize dev tooling, eliminate non-OSI and dead dependencies, and establish green CI quality gates before refactoring architecture.

1. **Tooling & CI (`chore/biome-vitest-ci`):**
   - Replace ESLint 8 + Airbnb + Prettier with **Biome** (`biome.json`).
   - Tighten TypeScript config (`strict: true`, `noUncheckedIndexedAccess: true` progressively per package).
   - Migrate Jest -> **Vitest** with `@vitest/coverage-v8` and migrate existing 18 test suites cleanly.
   - Add **Playwright** E2E scaffold with initial smoke + regression tests (zone + nodes + custom icon + connector + resize + undo/redo).
   - Add GitHub Actions PR workflow: Biome check, `tsc --noEmit`, Vitest + coverage, workspace build, Playwright E2E, `npm audit --omit=dev`, SPDX license allowlist script, Conventional Commits check.
   - Configure `release-please` (or Changesets) for automated SemVer + `CHANGELOG.md`.
2. **Licensing, Pruning & Security (`chore/prune-deps-and-licenses`):**
   - Add `"license": "MIT"` to all workspace `package.json` files and verify upstream MIT notices in `LICENSE`.
   - Remove dead/non-OSI packages: `gsap`, `paper`, `recharts`, `auto-bind`, `react-hook-form`, `file-saver`, and dead `Lasso.tsx`.
   - Replace `pathfinding` + `heap` with a small, well-tested internal TypeScript A* pathfinder.
   - Replace `chroma-js` with a small tested HSL/alpha helper.
   - Add `DOMPurify` sanitization for imported SVGs and rendered Markdown/HTML.
   - Replace `react-quill-new` / `quill` with lightweight Markdown editor + sanitized preview (bringing `npm audit --omit=dev` to 0 vulnerabilities).

**Exit criteria:** 0 `npm audit --omit=dev` advisories, 0 non-allowlisted runtime licenses, 0 deprecation warnings from lint/test tooling, all CI jobs green on PR.

---

## Phase 2 - Headless Core Package (`packages/fossflow-core`) (`ADR-0003`, `ADR-0005`)

**Branches:** `refactor/extract-fossflow-core`, `feat/native-svg-export`, `feat/semantic-layout-engine`

**Goal:** Extract a pure, zero-DOM, zero-React TypeScript core package that serves as the single source of truth for the UI, backend, and MCP server.

1. **Document Model & Schema (`refactor/extract-fossflow-core`):**
   - Define clean v2 Zod v4 diagram schema (decoupled from built-in icon catalogs; icons referenced by stable catalog ID; custom assets cleanly separated).
   - Auto-generate JSON Schema artifacts from Zod v4 schemas.
   - Move isometric math, bounding boxes, A* pathfinding, validation, and pure command-based mutations (`addNode`, `moveNodes`, `upsertZone`, `connect`, `delete`, etc.) into `fossflow-core`.
   - Add deep unit test suite covering geometry round-trips, collision handling, command undo/redo invariants, and validation edge cases.
2. **Native SVG Export (`feat/native-svg-export`):**
   - Implement deterministic vector SVG renderer directly in `fossflow-core` (usable both in browser and headlessly in CLI/MCP).
   - Implement PNG export in the browser by rasterizing the generated SVG on an offscreen `<canvas>` (allowing removal of abandoned `dom-to-image`).
3. **Semantic Layout Engine (`feat/semantic-layout-engine`):**
   - Implement `placeInZone`, `placeRelativeTo`, and `autoLayout` (zone-grouped layered flow / collision-free grid packing) with deterministic property/unit tests.

**Exit criteria:** `fossflow-core` compiles standalone with strict TS, has zero DOM/React dependencies, passes high-confidence functional tests, and generates valid SVG output.

---

## Phase 3 - Proper Self-Hostable Server (`packages/fossflow-server`) (`ADR-0003`)

**Branches:** `feat/rewrite-server`, `feat/docker-self-hosting`

**Goal:** Replace the prototype Express backend and dual Nginx+Node container with a hardened, observable, single-process self-hostable server.

1. **Backend Rewrite (`feat/rewrite-server`):**
   - Implement `fossflow-server` (Fastify or Hono on Node 22) serving:
     - Built static web app (single port, SPA fallback, configurable `BASE_PATH`).
     - Validated REST API for diagrams and custom icon assets (Zod request validation, strict ID allowlist preventing path traversal, atomic temp-file + rename persistence, payload limits).
     - WebSocket rooms for real-time canvas sync (revision tracking, broadcast on REST or MCP mutations).
     - Optional auth middleware (`AUTH_TOKEN` Bearer auth for API/WS/MCP), configurable CORS, structured JSON logging, `/healthz` and `/readyz`, graceful `SIGTERM` shutdown.
   - Add full API, WebSocket, and security regression test suite (traversal attempts, invalid payloads, auth rejection, concurrent writes).
2. **Self-Hosting Packaging (`feat/docker-self-hosting`):**
   - Clean multi-stage `Dockerfile` on `node:22-alpine`, running as non-root `node` user, built-in `HEALTHCHECK`.
   - Production `compose.yml` + `compose.dev.yml` + thorough `.env.example` and self-hosting guide (`docs/SELF_HOSTING.md`, covering reverse proxies like Caddy/Traefik/Nginx, persistent volumes, backups, and auth).
   - Automated multi-arch (`linux/amd64`, `linux/arm64`) Docker build verification in CI.

**Exit criteria:** `docker compose up` starts cleanly as non-root, passes `/healthz`, persists diagrams across restarts, syncs edits live over WebSocket, and passes security tests.

---

## Phase 4 - Native MCP Server and AI-Native Workflows (`packages/fossflow-mcp`) (`ADR-0005`)

**Branches:** `feat/mcp-server`, `feat/diagram-dsl` (optional)

**Goal:** Make AI agents first-class citizens for creating, editing, validating, and previewing isometric architecture diagrams.

1. **Native MCP Server (`feat/mcp-server`):**
   - Build `packages/fossflow-mcp` with `@modelcontextprotocol/sdk` directly importing `fossflow-core`.
   - Implement MCP resources (`diagram://{id}`, `diagram://{id}/svg`, `icons://catalog`) and tools (`list_diagrams`, `get_diagram`, `create_diagram`, `delete_diagram`, `search_icons`, `upsert_zone`, `upsert_node`, `connect_nodes`, `remove_elements`, `auto_layout`, `validate_diagram`, `export_svg`).
   - Support two transports:
     - `stdio` (local IDE/CLI agents talking to a local directory or `fossflow-server`).
     - Streamable HTTP (`/mcp`) mounted directly on `fossflow-server` (protected by `AUTH_TOKEN` when set).
   - End-to-end integration tests: agent creates a multi-zone architecture diagram via MCP tools -> validates cleanly -> broadcasts live update over WebSocket -> exports valid SVG.
2. **Optional Compact Text/YAML DSL (`feat/diagram-dsl`):**
   - Add concise declarative DSL compiling losslessly to `fossflow-core` JSON for low-token LLM authoring and git-friendly diagram-as-code workflows.

**Exit criteria:** Local MCP agent (over `stdio`) and remote MCP client (over Streamable HTTP) can create and update diagrams that appear live in the browser UI.

---

## Phase 5 - Canvas Remap and Full UI/UX Overhaul (`ADR-0004`)

**Branches:** `feat/document-store-and-canvas-remap`, `feat/ui-overhaul-tailwind`, `feat/pluggable-icon-packs`

**Goal:** Deliver a fast, ergonomic, Figma/Excalidraw-grade isometric editor with zero MUI bloat.

1. **Stage 1 - Single Document Store & Canvas Controls (`feat/document-store-and-canvas-remap`):**
   - Consolidate `modelStore`/`sceneStore`/`uiStateStore` into a clean document store executing `fossflow-core` commands + lightweight ephemeral viewport/interaction state.
   - Implement zoom-to-cursor, Spacebar + drag & middle-click pan, marquee multi-select, `Shift+Click` multi-select, `Delete`/`Backspace`, `Ctrl/Cmd+C`/`V`/`D`, `Ctrl/Cmd+A`, arrow-key nudging, improved connector routing/handles, and live WebSocket sync client.
   - Expand Playwright E2E regression suite to lock down every desktop interaction.
2. **Stage 2 - Modern UI Shell (`feat/ui-overhaul-tailwind`):**
   - Replace MUI v5 + Emotion with Tailwind CSS v4 + accessible headless primitives (Radix UI / Base UI).
   - Build floating canvas HUD: compact top tool dock, searchable collapsible icon/asset sidebar with drag-and-drop custom icon import, contextual right inspector panel, `Ctrl/Cmd+K` command palette, SVG/PNG/JSON export modal, light/dark mode.
3. **Stage 3 - Pluggable Icon Packs (`feat/pluggable-icon-packs`):**
   - Ship a clean MIT/CC0 default icon set in core; move vendor packs (`@isoflow/isopacks`) behind an optional plugin/pack interface with clear brand attribution.

**Exit criteria:** Full Playwright E2E suite passes, MUI/Emotion removed from production bundle, bundle size reduced dramatically, and all canvas shortcuts/interactions feel crisp at 60/120fps.

---

## Sequencing Summary

```text
Phase 0 (Governance + ADRs)
   -> Phase 1 (Biome, Vitest, Playwright, CI, License/Dep Cleanup)
      -> Phase 2 (fossflow-core: Schema, Commands, SVG Export, Auto-Layout)
         -> Phase 3 (fossflow-server: Hardened API, WS Sync, Docker Self-Hosting)
            -> Phase 4 (fossflow-mcp: stdio + HTTP MCP, Live Sync)
               -> Phase 5 (Canvas Remap + Tailwind UI/UX Overhaul + Icon Packs)
```

Note: Phases 4 and 5 can also be swapped if you want the overhauled UI/canvas ergonomics before building the MCP server, because both sit cleanly on top of `fossflow-core` and `fossflow-server`.
