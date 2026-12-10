# FossFLOW

Self-hostable, AI-native isometric architecture diagramming studio.

## About This Fork

This repository started as a personal fork of FossFLOW created out of frustration with lagging canvas drags, broken rectangle resizing, finicky connectors, and outdated dependencies. Because the upstream project appears unmaintained, I turned this fork into a clean rewrite tailored to how I build software.

I am a professional software developer and AI engineer, and I use AI coding tools alongside strict engineering standards, tests, and architecture decision records to build and maintain this as a personal project.

## What Changed in the Rewrite

- **Headless Core (`@fossflow/core`)** Pure TypeScript v2 Zod schema, JSON Schema export, immutable command mutations (including `upsertCustomIcon` / `removeCustomIcon`), 18 hand-crafted MIT isometric SVG core icons, 8-directional A* pathfinding, semantic auto-layout (`placeInZone`, `placeRelativeTo`, `autoLayout`), and deterministic vector SVG export with optional 2.5D tile projection.
- **Revamped Canvas & UI (`packages/fossflow-app`)** Rebuilt from scratch on Tailwind CSS v4, Radix UI, Lucide, Zustand, and self-hosted Roboto fonts with a floating collapsible left sidebar, bottom tool dock, contextual right inspector, `Cmd/Ctrl+K` command palette, dark and light themes, zoom-to-cursor, Spacebar/middle pan, marquee multi-select, whole-zone dragging (`Ctrl`/`Alt` for isolated zone drag), optional 2.5D isometric tile projection for flat 2D logos (global Settings / Command Palette toggle + per-icon Inspector override), and native SVG/PNG/JSON export.
- **Optional Icon Packs & Open Search (`ADR-0006`)** 3-tab `Icons & Assets` browser (`Library` | `Packs` | `Online`) supporting curated open packs (`Cloud Native Isometric` [CC BY-ND 4.0 unmodified + attribution + README], `Simple Icons — Infrastructure` [CC0-1.0], `Open Tech & Cloud Logos` [CC0-1.0]), IndexedDB persistence in local-only mode, `DATA_DIR/packs/` persistence on self-hosted servers, batched open-license Iconify search (`{MIT, Apache-2.0, ISC, CC0-1.0}`) with mirror fallback, and one-click removal of uploaded/online icons.
- **Self-Hostable Server (`@fossflow/server`)** Single-process non-root Node 22 server (Hono) serving the web app, validated REST API with path-traversal protection and atomic writes, optional icon pack API (`/api/packs`), WebSocket live canvas sync, optional Bearer `AUTH_TOKEN`, `/healthz` + `/readyz` probes, and Docker Compose packaging (`INSTALL_ICON_PACKS` build arg).
- **AI-Native MCP Server (`@fossflow/mcp`)** Native Model Context Protocol server over `stdio` and Streamable HTTP (`/mcp`) with 12 semantic tools and token-efficient resources wired into live WebSocket canvas sync.
- **Clean Licensing & Quality Gates** MIT core, automated SPDX license allowlist in CI, DOMPurify SVG/Markdown sanitization, Biome, strict TypeScript, Vitest + V8 coverage, Playwright E2E, and optional pluggable icon packs with explicit attribution.

## Quick Start

### Local Development

```bash
npm install
npm run build:core
npm run dev
```

Open `http://localhost:3000`.

### Self-Hosted Docker

```bash
cp .env.example .env
docker compose up -d --build
```

See [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) for authentication, reverse proxies (Caddy, Traefik, Nginx), and backups.

## Monorepo Packages

- `packages/fossflow-core` Headless diagram schema, commands, pathfinder, layout engine, and SVG exporter
- `packages/fossflow-app` Web studio (React, Tailwind CSS v4, Radix UI, Zustand, Rsbuild)
- `packages/fossflow-server` Self-hostable Hono API, WebSocket live sync, static SPA host, and `/mcp` mount
- `packages/fossflow-mcp` Native MCP server (`stdio` CLI and Streamable HTTP handler)

## Common Commands

```bash
npm run check               # Biome lint/format + strict tsc --noEmit
npm run check:licenses      # Verify all production dependencies against SPDX allowlist
npm test                    # Run Vitest suites across all workspaces
npm run test:coverage       # Run Vitest with V8 coverage reports
npm run build               # Build all packages
npm run test:e2e            # Run Playwright E2E regressions
npm run icons:install -- cloud-native-isometric simple-icons-infra # Pre-install optional packs
```

## Documentation

- [AGENTS.md](./AGENTS.md) Engineering standards, testing rules, and ADR gatekeeping
- [docs/adr/README.md](./docs/adr/README.md) Architecture Decision Log (`ADR-0001` through `ADR-0006`)
- [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) Phased rewrite roadmap
- [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) Docker Compose, auth, reverse proxies, and backups

## License

MIT. Original FossFLOW and Isoflow MIT copyright notices are preserved in [LICENSE](./LICENSE).
