# FossFLOW

Self-hostable, AI-native isometric architecture diagramming studio.

[![CI](https://github.com/stasys-hub/FossFLOW/actions/workflows/ci.yml/badge.svg)](https://github.com/stasys-hub/FossFLOW/actions/workflows/ci.yml)
[![Docker Build](https://github.com/stasys-hub/FossFLOW/actions/workflows/docker.yml/badge.svg)](https://github.com/stasys-hub/FossFLOW/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

![FossFLOW isometric architecture diagramming studio](docs/assets/studio-screenshot.png)

## Highlights

- **Headless Core (`@fossflow/core`)** — Pure TypeScript v2 Zod schema, JSON Schema export, immutable command mutations, 18 built-in MIT isometric core icons, 8-directional A* pathfinding, semantic auto-layout (`placeInZone`, `placeRelativeTo`, `autoLayout`), and deterministic vector SVG export with optional 2.5D tile projection.
- **Modern Studio UI (`packages/fossflow-app`)** — Built on React, Tailwind CSS v4, Radix UI, Lucide, Zustand, and self-hosted Roboto typography. Includes a collapsible left sidebar, bottom tool dock, contextual right inspector, `Cmd/Ctrl+K` command palette, drag-and-drop placement, context menus, inline editing, multi-view diagrams, starter templates, optional 2.5D tile projection for flat 2D logos, dark/light themes, 100-step undo/redo, and SVG/2x PNG/JSON/clipboard export.
- **Optional Icon Packs & Open Iconify Search (`ADR-0006`)** — 3-tab `Icons & Assets` browser (`Library` | `Packs` | `Online`) supporting curated optional packs (`cloud-native-isometric`, `simple-icons-infra`, `open-tech-logos`), IndexedDB browser persistence in local-only mode, `DATA_DIR/packs/` persistence on self-hosted servers, and batched open-license Iconify search (`MIT`, `Apache-2.0`, `ISC`, `CC0-1.0`) with mirror fallback.
- **Self-Hostable Hono Server + Live WebSocket Sync (`@fossflow/server`)** — Single-process non-root Node 22 server serving the static SPA, validated REST API with atomic JSON writes, real-time WebSocket live canvas sync (`/ws/diagrams/:id`), optional Bearer `AUTH_TOKEN`, `/healthz` and `/readyz` probes, and hardened Docker Compose packaging.
- **Native MCP Server & Agent Skill (`@fossflow/mcp`)** — Native Model Context Protocol server over `stdio` and Streamable HTTP (`/mcp`) exposing **18 semantic tools**, **4 token-efficient resources** (`icons://catalog`, `templates://catalog`, `diagram://{id}`, `diagram://{id}/svg`), and **2 guided prompts** (`design_architecture`, `review_diagram`) wired into live WebSocket sync, paired with the [`fossflow-architect`](./skills/fossflow-architect/SKILL.md) Agent Skill.

## Monorepo Architecture

| Package | Name | Responsibility |
| --- | --- | --- |
| [`packages/fossflow-core`](./packages/fossflow-core) | `@fossflow/core` | Headless v2 diagram schema, immutable commands, A* pathfinder, layout engine, built-in icons, and SVG exporter |
| [`packages/fossflow-app`](./packages/fossflow-app) | `fossflow-app` | Isometric diagramming web studio (React, Tailwind CSS v4, Radix UI, Zustand, Rsbuild) |
| [`packages/fossflow-server`](./packages/fossflow-server) | `@fossflow/server` | Self-hostable Hono API, static SPA host, WebSocket live sync, and Streamable HTTP `/mcp` mount |
| [`packages/fossflow-mcp`](./packages/fossflow-mcp) | `@fossflow/mcp` | Native MCP server (`stdio` CLI and Streamable HTTP handler) |

## Quick Start

### Local Development

Requires Node.js `>=20` (Node 22 recommended) and npm `>=10`.

```bash
npm install
npm run build:core
npm run dev
```

Open `http://localhost:3000`.

### Self-Hosted Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

Verify the service probes and open `http://127.0.0.1:3000`:

```bash
curl http://127.0.0.1:3000/healthz
curl http://127.0.0.1:3000/readyz
```

See [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) for `AUTH_TOKEN` setup, reverse proxies (Caddy, Traefik, Nginx), `INSTALL_ICON_PACKS`, and volume backups.

### Connecting an AI Agent via MCP

You can connect MCP-compatible coding agents (Claude Code, Cursor, Antigravity, Codex, Windsurf) either over **Streamable HTTP** (`/mcp`) against a running server or over **local `stdio`** built from this workspace.

- See [docs/AI_AND_MCP.md](./docs/AI_AND_MCP.md) for complete setup instructions, all **18 MCP tools**, **4 resources**, **2 prompts**, and live WebSocket canvas sync details.
- Install or reference [skills/fossflow-architect/SKILL.md](./skills/fossflow-architect/SKILL.md) so AI agents follow FossFLOW's semantic zone padding, `labelHeight`, `core:*` icon, and `validate_diagram` conventions.

#### Option A: Streamable HTTP (`/mcp`)

Start `@fossflow/server` (locally or via Docker Compose) and point your MCP client to:

```text
http://localhost:3000/mcp
```

If `AUTH_TOKEN` is set on the server, pass `Authorization: Bearer <AUTH_TOKEN>` in your MCP client headers. Edits made through `/mcp` broadcast immediately over WebSocket to open studio sessions.

#### Option B: Local `stdio` CLI

Build `@fossflow/core` and `@fossflow/mcp` locally:

```bash
npm run build:core
npm run build:mcp
```

Then configure your MCP client to launch `packages/fossflow-mcp/dist/cli.js` over `stdio`:

```json
{
  "mcpServers": {
    "fossflow": {
      "command": "node",
      "args": ["/absolute/path/to/FossFLOW/packages/fossflow-mcp/dist/cli.js"],
      "env": {
        "FOSSFLOW_SERVER_URL": "http://localhost:3000"
      }
    }
  }
}
```

- Set `FOSSFLOW_SERVER_URL` (and optionally `FOSSFLOW_AUTH_TOKEN`) to sync directly with a running `@fossflow/server` instance.
- Omit `FOSSFLOW_SERVER_URL` and set `FOSSFLOW_DATA_DIR` (defaults to `./data`) to read and write diagram JSON files directly on disk.

## Testing & Quality Gates

```bash
npm run check               # Biome lint/format + strict tsc --noEmit
npm run check:licenses      # Verify production dependencies against SPDX allowlist
npm test                    # Run Vitest suites across all workspaces
npm run test:coverage       # Run Vitest with V8 coverage reports
npm run build               # Build all packages
npm run test:e2e            # Run Playwright E2E suite
npm run icons:install -- cloud-native-isometric simple-icons-infra # Pre-install optional packs
```

## Documentation

| Document | Description |
| --- | --- |
| [docs/AI_AND_MCP.md](./docs/AI_AND_MCP.md) | 18 MCP tools, 4 resources, 2 prompts, client setup, and live WebSocket canvas sync |
| [skills/fossflow-architect/SKILL.md](./skills/fossflow-architect/SKILL.md) | AI agent skill for Claude Code, Cursor, Antigravity, and Codex |
| [llms.txt](./llms.txt) | Token-efficient repository index for LLMs and coding tools |
| [schemas/diagram.v2.schema.json](./schemas/diagram.v2.schema.json) | Machine-readable v2 JSON Schema exported from `@fossflow/core` |
| [LLM-GENERATION-GUIDE.md](./LLM-GENERATION-GUIDE.md) | Standalone v2 JSON authoring guide and built-in `core:*` icon reference |
| [docs/SELF_HOSTING.md](./docs/SELF_HOSTING.md) | Docker Compose, Bearer auth, reverse proxies, optional icon packs, and backups |
| [AGENTS.md](./AGENTS.md) | Engineering standards, testing rules, and ADR gatekeeping |
| [docs/adr/README.md](./docs/adr/README.md) | Architecture Decision Log (`ADR-0001` through `ADR-0006`) |
| [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) | Phased rewrite roadmap |

## License & Credits

Released under the [MIT License](./LICENSE).

FossFLOW builds upon the open-source lineage of upstream FossFLOW and Isoflow; original MIT copyright notices are preserved in [LICENSE](./LICENSE).
