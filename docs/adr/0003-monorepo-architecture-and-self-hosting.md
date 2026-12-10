# ADR-0003 Monorepo Layering, Runtime Language, and Self-Hosting

- **Status:** Proposed
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

Currently the monorepo has three tightly coupled packages:

- `packages/fossflow-lib` mixes domain schemas, isometric geometry, pathfinding, Zustand stores, interaction state machines, and MUI UI components in a single package.
- `packages/fossflow-app` is a thin shell using `localStorage` and an optional backend service.
- `packages/fossflow-backend` is a 197-line Express file server with no validation, no path-traversal protection (`path.join(STORAGE_PATH, `${req.params.id}.json`)`), no live sync, and unimplemented git backup.
- `Dockerfile` runs Node + Nginx together in one container via a shell entrypoint script.

We want to rewrite the backend cleanly, introduce a native MCP server, overhaul the UI/UX, and make self-hosting first-class (secure, observable, easy to run via Docker Compose). Backwards compatibility with legacy internals is not a constraint.

## Options Considered

1. **Option A (Recommended) - TypeScript monorepo with clean layered packages (`core`, `renderer`, `app`, `server`, `mcp`) + hardened single-runtime Docker container**
   - Pros: Single source of truth for schemas, validation, graph operations, and layout in `packages/fossflow-core` shared directly by the browser UI, backend API, and MCP server. Zero cross-language schema drift, unified CI/testing, and clean single-process Node server (serving static built SPA + REST API + WebSocket live sync + Streamable HTTP MCP on one port, no Nginx/Node dual-process shell hack needed).
   - Cons: Requires Node 22 runtime inside the Docker image (still small on `node:22-alpine`).
2. **Option B - TypeScript frontend (`core`, `app`) + Rust backend/MCP server**
   - Pros: Tiny single static binary, high performance, great if later wrapping in Tauri.
   - Cons: Duplicates diagram schema, validation, and layout logic across TypeScript and Rust, doubling maintenance and CI complexity during rapid UI/UX iteration.
3. **Option C - TypeScript frontend + Python FastAPI/FastMCP backend**
   - Pros: Familiar Python ecosystem (`pytest`, `mypy`, `ruff`) and easy integration with Python agent frameworks.
   - Cons: Same cross-language schema/layout duplication with browser TS; heavier Docker image (Node build + Python runtime).

## Decision

Adopt **Option A** (keeping the JSON diagram schema and HTTP/WebSocket wire protocol language-agnostic so optional Python SDKs or Rust CLI tools can be added later without rewrites):

### Monorepo Package Layout

- `packages/fossflow-core` - Pure TypeScript, zero React/DOM dependencies. Owns versioned diagram Zod v4 schemas + JSON Schema export, pure graph/document mutations (command pattern), A* pathfinding, isometric math, semantic auto-layout, and native SVG generation.
- `packages/fossflow-renderer` (or merged into `fossflow-lib` initially) - Canvas rendering, interaction state machines, and headless hooks built strictly on `fossflow-core`.
- `packages/fossflow-app` - Self-contained web application (PWA) consuming `core` and `renderer`.
- `packages/fossflow-server` - Clean rewritten backend (Fastify or Hono on Node 22) providing:
  - Static serving of the built web app (single port, single process, graceful `SIGTERM` shutdown).
  - Validated REST API for diagrams and custom icon libraries (strict ID allowlist regex to prevent path traversal, atomic file writes via temp-file + rename, configurable size limits).
  - WebSocket room broadcast for live canvas sync (browser <-> MCP <-> multi-tab).
  - Optional Bearer token / basic auth middleware for internet-exposed self-hosted instances, configurable CORS, structured JSON logs, and `/healthz` + `/readyz` endpoints.
  - Optional pluggable storage driver (local filesystem directory default; SQLite or Git-backed adapter later).
- `packages/fossflow-mcp` - Native MCP server using `@modelcontextprotocol/sdk` (supporting both `stdio` for local IDEs/CLIs and Streamable HTTP mounted on `fossflow-server`).

### Proper Self-Hosting Setup

- Clean multi-stage `Dockerfile` running as a non-root `node` user on `node:22-alpine`, with `HEALTHCHECK` against `/healthz`.
- Production-ready `compose.yml` with named volume (`/data`), documented `.env.example`, read-only root filesystem support where practical, and reverse-proxy friendliness (`TRUST_PROXY`, `BASE_PATH`).
- Optional server storage toggle remains clean: works both fully local-only (browser IndexedDB/OPFS + JSON import/export) and server-backed.

## Consequences

- Eliminates path-traversal risk and dual Nginx+Node entrypoint fragility in the current backend/Docker setup.
- Clean SOLID separation lets the UI overhaul and MCP server share identical validated operations from `fossflow-core`.
- Adds a one-time package split refactor before the full UI overhaul.

## Verification

- `docker build` succeeds cleanly, container runs as non-root, `/healthz` reports healthy, and CRUD + WebSocket sync + MCP endpoints pass integration tests against a temporary volume.
- Security tests verify path-traversal IDs (`../etc/passwd`), oversized payloads, and unauthorized requests (when auth token is configured) are rejected.
