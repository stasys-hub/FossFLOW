# Implementation Plan

Phased roadmap for turning this fork into a clean, well-tested, self-hostable, AI-native isometric diagramming platform.

Every phase is gated on approval of its corresponding ADR(s) in [docs/adr/README.md](./adr/README.md), implemented on dedicated feature branches, and merged to `main` only after all CI quality gates pass.

---

## Phase 0 - Engineering Foundations and Governance (Completed on `main`)

- [x] Author `AGENTS.md` with KISS/SOLID rules, TSDoc/comment standards, branching, and ADR gatekeeping.
- [x] Author `docs/adr/README.md`, ADR template, and ADRs (`ADR-0001` through `ADR-0006`).
- [x] Maintainer reviews and marks `ADR-0001` through `ADR-0006` as `Accepted`.
- [ ] Switch GitHub default branch from `master` to `main` and enable PR + CI branch protection (on push).

---

## Phase 1 - Tooling, CI/CD, and Dependency/License Cleanup (`ADR-0001`, `ADR-0002` — Completed on `main`)

- [x] Replace ESLint 8 + Airbnb + Prettier with **Biome** (`biome.json`).
- [x] Enforce strict `tsc --noEmit` across all workspaces (`noUncheckedIndexedAccess: true` on all new packages).
- [x] Migrate Jest -> **Vitest** with `@vitest/coverage-v8`.
- [x] Add **Playwright** E2E suite (`playwright.config.ts`, `e2e/canvas-smoke.spec.ts`).
- [x] Add GitHub Actions CI + `release-please` + SPDX license check script (`scripts/check-licenses.mjs`).
- [x] Add `"license": "MIT"` to all workspace `package.json` files and prune dead/non-OSI packages (`gsap`, `paper`, `recharts`, `auto-bind`, `react-hook-form`, `file-saver`, `pathfinding`, `heap`, `chroma-js`, `react-quill-new`, `quill`).
- [x] Add `DOMPurify` SVG/Markdown sanitization and tested internal A* + color utilities (`0` vulnerabilities).

---

## Phase 2 - Headless Core Package (`packages/fossflow-core`) (`ADR-0003`, `ADR-0005` — Completed on `main`)

- [x] Clean v2 Zod v4 diagram schema + `exportDiagramJsonSchema()` + legacy v1 importer.
- [x] Pure zero-DOM isometric geometry, 8-directional A* pathfinder with obstacles, batch `applyCommand`/`applyCommands`, and referential/collision validation.
- [x] Built-in MIT `CORE_ICONS` catalog (`18` core icons).
- [x] Semantic layout engine (`placeInZone`, `placeRelativeTo`, `autoLayout` with `layered`, `grid`, and `zone-grouped` strategies).
- [x] Deterministic headless isometric vector SVG exporter (`exportDiagramToSvg`) matching live canvas styling.

---

## Phase 3 - Proper Self-Hostable Server (`packages/fossflow-server`) (`ADR-0003` — Completed on `main`)

- [x] Rewritten Node 22 Hono server serving static SPA, validated REST API (strict ID allowlist + atomic writes + `413` limits), WebSocket live sync rooms (`/ws/diagrams/:id`), optional Bearer `AUTH_TOKEN`, `/healthz` + `/readyz`, and graceful shutdown.
- [x] Multi-stage non-root Node 22 `Dockerfile`, hardened `compose.yml` + `compose.dev.yml`, `.env.example`, and `docs/SELF_HOSTING.md`.
- [x] Full HTTP, WebSocket live sync, and security regression tests.

---

## Phase 4 - Native MCP Server (`packages/fossflow-mcp`) (`ADR-0005` — Completed on `main`)

- [x] Native `@modelcontextprotocol/sdk` server exposing 3 token-efficient resources (`icons://catalog`, `diagram://{id}`, `diagram://{id}/svg`) and 12 semantic tools.
- [x] Supports both `stdio` CLI (`LocalDirectoryBackend` or `RemoteServerBackend`) and Streamable HTTP (`/mcp`) mounted directly on `@fossflow/server` with live WebSocket broadcast.
- [x] End-to-end MCP protocol and `MCP -> Server -> WebSocket` live-sync integration tests.

---

## Phase 5 - Canvas Remap and Full UI/UX Overhaul (`ADR-0004` — Implemented on `feat/ui-revamp`)

- [x] Single Zustand document store executing `@fossflow/core` commands with 100-step undo/redo, drag transactions, multi-select, copy/paste/duplicate, arrow-key nudging, zoom-to-cursor, zoom-to-fit, and live WebSocket sync client.
- [x] Native vector SVG + 2x offscreen canvas PNG export (removing `dom-to-image` from app).
- [x] Replace MUI v5 + Emotion + `@isoflow/isopacks` with Tailwind CSS v4 + Radix UI + Lucide + self-hosted Roboto/Roboto Mono (`92%` JS bundle reduction, `0` license exceptions).
- [x] Floating collapsible left sidebar (`248px` <-> `60px`), workspace drawers (Diagrams, Icons & Assets, Layers, Auto-Layout & AI, Import/Export, Validation, Settings), bottom-center tool dock, contextual right inspector, bottom-right zoom pill, `Cmd/Ctrl+K` command palette, whole-zone dragging (`Ctrl`/`Alt` isolated zone drag), and dark/light themes.
- [x] Evict legacy cache-first PWA service worker so browsers always serve fresh builds.

---

## Phase 6 - Optional Icon Pack Manager (`ADR-0006` — Next on `feat/ui-revamp`)

- [ ] Curated optional icon pack registry (`cloud-native-isometric` [CC BY-ND 4.0 unmodified + attribution + README], `simple-icons` [CC0-1.0], `open-cloud` [Azure MIT / GCP Apache-2.0 / Kubernetes Apache-2.0]) plus live Iconify search filtered strictly to `{MIT, Apache-2.0, ISC, CC0-1.0}`.
- [ ] Server pack endpoints (`/api/packs`, `POST /api/packs/:id/install`, `DELETE /api/packs/:id`) storing packs safely in `DATA_DIR/packs/`, plus local browser IndexedDB/localStorage pack support for offline/local-only mode.
- [ ] Build/CLI optional extras installer (`npm run icons:install <pack...>` and Docker `INSTALL_ICON_PACKS` build arg).
- [ ] In-app Pack Manager UI inside `Icons & Assets` panel displaying exact license tags, creator attribution links, and one-click Install / Remove + live Iconify search.
- [ ] Unit and integration tests verifying pack manifest validation, unmodified SVG + attribution preservation, path-traversal protection, and pack search/filtering.
