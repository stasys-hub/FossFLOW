# ADR-0011 Container and Kubernetes Infrastructure Importers

- **Status:** Accepted
- **Date:** 2026-12-16
- **Decision Makers:** Maintainer

## Context

Architects and platform engineers already describe their running systems in declarative container and orchestration manifests:

1. **Compose Spec** (`compose.yml` / `docker-compose.yml`, shared across both **Docker Compose** and **Podman Compose**).
2. **Podman Quadlets** (`.container`, `.network`, `.pod`, `.volume` systemd unit files) and **`podman generate kube`** YAML output.
3. **Kubernetes YAML** and **`helm template`** rendered multi-document manifests (`Namespace`, `Ingress`, `HTTPRoute`, `Service`, `Deployment`, `StatefulSet`, `DaemonSet`, `Pod`, `Job`, `CronJob`, `PersistentVolumeClaim`, `NetworkPolicy`, and optionally `ConfigMap` / `Secret`).

Today, turning these existing manifests into a FossFLOW isometric diagram requires manually placing every service or asking an external LLM to interpret the files and emit diagram commands. Providing deterministic, local, zero-LLM importers in `@fossflow/core` gives developers an instant "paste/drop manifest → isometric architecture diagram" workflow in both the Studio UI and the native MCP server (`@fossflow/mcp`).

This introduces architectural decisions around parsing dependencies, security (secret handling and YAML bomb protection), intermediate representation, layout determinism, and future extensibility (Terraform/OpenTofu, Mermaid, D2, etc.).

## Options Considered

1. **Option A (Recommended) — Shared Intermediate `InfraGraph` Pipeline in `@fossflow/core` with `yaml` (ISC, zero-dep) + Zero-Dep Quadlet INI Parser**
   - Pros:
     - **Pure, deterministic, zero-DOM:** Runs identically in the browser (`fossflow-app`), Node CLI/server (`@fossflow/server`), and AI tooling (`@fossflow/mcp`) without shelling out to `docker`, `podman`, `kubectl`, or `helm`.
     - **Minimal, clean dependency footprint:** Adds only `yaml` (ISC license, zero transitive dependencies, full YAML 1.2 + multi-document `parseAllDocuments` + built-in `maxAliasCount` protection) to `@fossflow/core`. Podman Quadlets use a small, zero-dependency systemd INI parser (`~70` lines of TypeScript).
     - **Single shared mapping & layout engine:** All three formats lower into a normalized `InfraGraph` (zones, nodes with smart icon inference, typed edges, metadata warnings), then feed into `@fossflow/core`'s existing `autoLayout` engine — keeping future Tier 2/3 importers (Terraform JSON, Mermaid, D2) trivial to plug in later.
     - **Strict secret hygiene:** Never copies secret values or environment variable values into diagram nodes, descriptions, or exports.
   - Cons:
     - Static manifest parsing cannot resolve dynamic runtime state (such as external Helm values before `helm template` or runtime-only service mesh routing); users supply rendered YAML for Helm charts.
2. **Option B — Official Kubernetes / Docker Client SDKs (`@kubernetes/client-node`, `compose-spec` validators)**
   - Pros: Exhaustive upstream type definitions.
   - Cons: Heavy Node-only dependency trees, breaks browser-only execution in `fossflow-app` / GitHub Pages, and pulls in transitive packages outside our minimal-dependency standard.
3. **Option C — LLM-Only Conversion via MCP Prompts**
   - Pros: Zero parser code to maintain.
   - Cons: Non-deterministic, slow, requires an active LLM session, and unavailable to users pasting a `compose.yml` directly into the Studio Import dialog.

## Decision

Adopt **Option A**: implement a deterministic, pure-TypeScript infrastructure import pipeline in `packages/fossflow-core/src/importers/` supporting **Compose Spec**, **Podman Quadlets & `podman generate kube`**, and **Kubernetes / `helm template` YAML**, exposed in both the Studio **Import / Export** modal and the `@fossflow/mcp` server.

### 1. Dependency Addition (`ADR-0002` Compliant)

- Add `yaml` (ISC license, zero transitive dependencies) to `packages/fossflow-core/package.json`.
- Implement the Podman Quadlet systemd unit parser in pure TypeScript with zero external dependencies.

### 2. Shared Pipeline Architecture (`packages/fossflow-core/src/importers/`)

```
Raw text / multi-file bundle
  ├─ detectInfraFormat()       → 'compose' | 'quadlet' | 'kubernetes'
  ├─ parseComposeSpec()        ─┐
  ├─ parsePodmanQuadlets()     ─┼─► InfraGraph (zones, nodes, edges, warnings)
  └─ parseKubernetesYaml()     ─┘
                                      │
                                      ▼
                            infraGraphToDiagram()
              (icon inference + autoLayout('zone-grouped' | 'layered'))
                                      │
                                      ▼
                    Validated v2 DiagramDocument + ImportReport
```

- **Smart Icon Inference:** Deterministically maps container images, resource kinds, and service names onto FossFLOW's built-in `CORE_ICONS` (e.g., `postgres`/`mysql`/`mongo`/`mariadb` → `core:database`, `redis`/`memcached`/`valkey` → `core:cache`, `kafka`/`rabbitmq`/`nats` → `core:queue`, `nginx`/`traefik`/`caddy`/`envoy`/`haproxy`/Ingress → `core:gateway` or `core:load-balancer`, `prometheus`/`grafana`/`jaeger`/`otel` → `core:observability`, `minio`/`s3`/PVC/Volume → `core:storage`, `keycloak`/`authelia`/`dex` → `core:auth`, generic workloads → `core:container` or `core:server`).
- **ImportReport:** Returns `{ document, format, summary: { zones, nodes, connectors }, warnings }` so the UI and MCP callers can preview what was detected and surface non-fatal warnings (e.g., skipped unsupported CRDs or truncated large clusters).

### 3. Per-Format Mapping Specification

#### A. Compose Spec (`compose.yml` / `docker-compose.yml` — Docker Compose & Podman Compose)
- **Zones:** Custom named `networks` become zones grouping member services. If no custom networks are declared, services are grouped cleanly by inferred tier (`Edge`, `Services`, `Data & Storage`).
- **Nodes:** Each entry under `services` becomes a node; description summarizes `image` (or `build` context) and published `ports`. Named `volumes` referenced by services become optional storage nodes (`includeVolumes`, default `true`).
- **Connectors:**
  - `depends_on` (both list and `{ condition }` map forms) → solid forward connectors.
  - `links` → solid forward connectors.
  - Named volume mounts (`volumes:`) → dashed connectors to the volume node.
  - Safe topology inference from `environment` host references (e.g., matching another service name in URLs like `postgres://...` or `REDIS_HOST=redis`) → dashed connectors, **never copying the env var value**.

#### B. Podman Quadlets (`.container`, `.network`, `.pod`, `.volume`) & `podman generate kube`
- **Multi-file or single-paste input:** Accepts either a `Record<string, string>` map of filenames to contents (multi-file drop/upload or MCP tool) or a single pasted text block delimited by filename headers / `---`.
- **Zones:** `.pod` and `.network` units create zones grouping containers referencing `Pod=<name>.pod` or `Network=<name>.network`.
- **Nodes:** `.container` units become nodes (description shows `Image=` and `PublishPort=`); `.volume` units become optional storage nodes (`includeVolumes`, default `true`).
- **Connectors:** Systemd unit ordering/dependency directives (`Requires=`, `Wants=`, `After=`) targeting other imported units become solid forward connectors; `Volume=` references become dashed connectors to storage nodes.
- **`podman generate kube` YAML:** Automatically detected and routed through the Kubernetes YAML parser, preserving Podman pod grouping, multi-container pods, published host ports, and PVCs cleanly.

#### C. Kubernetes YAML & `helm template` Output
- **Multi-document parsing:** Uses `yaml.parseAllDocuments` to parse concatenated `---` manifests (as produced by `helm template`, `kustomize build`, or `podman generate kube`), ignoring empty documents and YAML comments.
- **Zones:** Distinct `metadata.namespace` values (and explicit `kind: Namespace` docs) become zones. Single-namespace manifests optionally group by tier (`Ingress`, `Workloads`, `Data`) when `groupSingleNamespaceByTier` is enabled (default `true`).
- **Nodes:**
  - Workloads: `Deployment`, `StatefulSet`, `DaemonSet`, `Pod`, `Job`, `CronJob` (description shows `kind`, replica count when present, container image(s), and container ports; multi-container Podman pods list containers cleanly or optionally split).
  - Networking: `Ingress` / `HTTPRoute` → `core:gateway`; `Service` → `core:load-balancer` / `core:network`.
  - Storage: `PersistentVolumeClaim` → `core:storage`.
  - Configuration (`ConfigMap`, `Secret`): **excluded by default** (`includeConfigResources: false`) to prevent noisy diagrams on large Helm charts, with an opt-in toggle.
- **Connectors:**
  - `Ingress` (`rules[].http.paths[].backend.service.name` + `defaultBackend`) and `HTTPRoute` (`backendRefs`) → `Service` (labeled with path/port, e.g. `HTTPS /api`).
  - `Service` (`spec.selector`) → matching Workloads (`spec.template.metadata.labels` or `Pod.metadata.labels`, labeled with port/protocol).
  - Workloads (`volumes[].persistentVolumeClaim.claimName` / `volumeClaimTemplates`) → `PersistentVolumeClaim` (dashed).
  - `NetworkPolicy` (`spec.podSelector` + `ingress[].from[].podSelector` / `egress[].to[].podSelector`) → dashed policy connectors (`Allowed`) when matching imported workloads.

### 4. Security, Secret Hygiene, and Resource Guards

- **Zero code execution / zero network access:** Pure deterministic string parsing only; never evaluates templates, never runs shell commands, never fetches remote schemas or charts.
- **Strict secret redaction:** `Secret.data`, `Secret.stringData`, `ConfigMap.data`, Compose `environment` values, and Quadlet `Environment=` values are **never** copied into node names, descriptions, tags, or metadata. Only resource names and safe structural host references are inspected.
- **Parser DoS limits:**
  - Maximum raw input size: `1 MiB` (`MAX_INFRA_IMPORT_BYTES = 1_048_576`).
  - YAML alias expansion cap: `maxAliasCount: 50` in `yaml.parseAllDocuments` (blocks billion-laughs YAML alias bombs).
  - Maximum generated nodes per import: `200` (excess items are summarized cleanly in `ImportReport.warnings`).

### 5. Studio UI and MCP Integration

- **Import / Export Modal (`ImportExportPanel.tsx`):**
  - Add an **Infrastructure** import section supporting drag-and-drop (including multi-file drop for Quadlets), file picker (`.yml`, `.yaml`, `.container`, `.pod`, `.network`, `.volume`), or paste.
  - Auto-detects format and shows a live preview summary (`Detected Kubernetes YAML · 7 nodes · 2 zones · 8 connectors`) + checkboxes (`Include volumes`, `Include ConfigMaps & Secrets`) before clicking **Import into Active View** or **Create New Diagram**.
- **Native MCP Server (`@fossflow/mcp`):**
  - Add semantic tool **`import_infrastructure`** accepting `{ format?: 'auto' | 'compose' | 'quadlet' | 'kubernetes', content?: string, files?: Record<string, string>, diagramId?, viewId?, title?, includeVolumes?, includeConfigResources? }` so AI agents can convert local repo manifests into live synced diagrams deterministically in one tool call.

## Consequences

- **Positive:**
  - Delivers high-impact developer workflow ("paste `compose.yml` / Quadlets / `helm template` → editable 2.5D architecture diagram") across local dev, GitHub Pages, Docker self-hosting, and MCP agents.
  - Adds only one tiny, zero-dependency, ISC-licensed YAML parser (`yaml`).
  - Establishes the reusable `InfraGraph` abstraction so Tier 2/3 importers (Terraform/OpenTofu JSON, Mermaid, D2, PlantUML) can be added cleanly in future ADRs without duplicating layout or icon inference logic.
- **Tradeoffs & Risks:**
  - Complex Helm charts must be pre-rendered (`helm template`) before import because Go template directives (`{{ .Values.* }}`) are not valid YAML. The UI will display a helpful hint if Go template braces are detected.
  - Very dense Kubernetes clusters (50+ services) may still benefit from manual view splitting or tier filtering after initial auto-layout.

## Verification

- **Unit tests (`@fossflow/core`):**
  - Compose Spec fixtures (multi-network microservices, `depends_on` list + object forms, named volumes, env-host inference, secret value redaction).
  - Podman Quadlet fixtures (`.pod` + `.network` + multiple `.container` + `.volume` files, `Requires=`/`After=` edges, single-paste and multi-file map inputs) plus a real `podman generate kube` YAML fixture.
  - Kubernetes / `helm template` fixtures (multi-namespace Ingress → Service → Deployment/StatefulSet → PVC + `NetworkPolicy` + `ConfigMap`/`Secret` toggle + secret value redaction).
  - Security & resilience tests: YAML alias bomb rejection, `>1 MiB` input rejection, Go-template detection hint, and zero-leak verification that secret/password values never appear anywhere in the resulting `DiagramDocument` or exported SVG.
- **Integration tests (`fossflow-app` & `@fossflow/mcp`):**
  - Studio Import modal format auto-detection, preview counts, and import into active view / new diagram.
  - MCP `import_infrastructure` tool end-to-end test producing a valid persisted diagram and broadcasting live sync updates.
- **Quality gates:** `npm run check`, `npm test`, `npm run build`, `npm run check:licenses`, and `npm run test:e2e`.
