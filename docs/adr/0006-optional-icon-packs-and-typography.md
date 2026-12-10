# ADR-0006 Optional Icon Pack Architecture and Self-Hosted Typography

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

The core FossFLOW monorepo is strictly MIT-licensed with a clean, OSI-permissive production dependency tree (`303+` verified packages). Maintainer feedback identified two visual and workflow upgrades needed next:

1. **Richer architecture icon sets without polluting core licensing:**
   - Core currently ships 18 built-in MIT isometric block icons (`@fossflow/core`).
   - Users want rich cloud-native, DevOps, database, and infrastructure icons (such as `fjudith/cloud-native-isometric-icons` under **CC BY-ND 4.0**, `simple-icons` under **CC0-1.0**, and open Iconify subsets under **MIT / Apache-2.0 / ISC / CC0**), ideally installable optionally (similar to Python `package[full]` / `package[icons]` extras) or toggled directly from inside the app with explicit license attribution.
   - Commercial stock aggregators such as **Flaticon** prohibit scraping, bundling, sublicensing, or redistributing icons inside diagram editors under their free terms and must **not** be integrated as automated or redistributable packs.
2. **Consistent self-hosted technical typography:**
   - The UI and SVG exports currently fall back to OS system fonts (`Inter`, `-apple-system`, `Segoe UI`), causing inconsistent text metrics across Linux, macOS, and Windows and minor layout differences between live canvas and exported SVGs/PNGs.
   - Self-hosted open-source fonts (`@fontsource/roboto` and `@fontsource/roboto-mono`, licensed under **SIL OFL-1.1**) eliminate external CDN calls for offline/self-hosted Docker deployments and give consistent rendering.

## Options Considered

1. **Option A (Recommended) - Optional Pluggable Icon Pack Manager (CLI/Docker extras + In-App Installer) + Self-Hosted Roboto Typography**
   - Pros: Keeps `@fossflow/core` and default install 100% MIT and tiny; lets users opt into packs via CLI/Docker (`INSTALL_ICON_PACKS=cloud-native,simple-icons`) or one-click inside the Icons panel; enforces per-pack license metadata and attribution badges (preserving CC BY-ND 4.0 unmodified SVG + README requirements); blocks non-redistributable sources like Flaticon while still letting users drag-and-drop personal custom SVGs/PNGs locally.
   - Cons: Requires a pack manifest schema, server/local pack storage endpoint (`/api/packs`), and CI verification for pack attribution metadata.
2. **Option B - Bundle all icon packs directly into `packages/fossflow-app`**
   - Pros: Zero runtime installation step.
   - Cons: Bloats the base bundle by several megabytes, mixes CC BY-ND 4.0 assets directly into the core MIT distribution, and forces every user to ship packs they may not want.

## Decision

Adopt **Option A**:

### 1. Optional Icon Pack Manager (`@fossflow/server` + `packages/fossflow-app`)

- **Core remains MIT-only:** `@fossflow/core` ships only the built-in MIT `CORE_ICONS` catalog.
- **Curated Optional Pack Registry:** Define a typed manifest for redistributable open-license packs, starting with:
  - `cloud-native-isometric` (`fjudith/cloud-native-isometric-icons`, **CC BY-ND 4.0** — Attribution: Florian Judith & Marie Dao). Assets are fetched and stored **strictly unmodified** alongside the upstream README and attribution notice to comply with `-ND`.
  - `simple-icons` (`simple-icons`, **CC0-1.0**) — 3,400+ tech/database/infrastructure SVGs.
  - `open-cloud` (official **MIT** Azure + **Apache-2.0** GCP + **Apache-2.0** Kubernetes/CNCF sets, honoring trademark guidelines).
  - Optional live search over **Iconify** collections strictly filtered to `{MIT, Apache-2.0, ISC, CC0-1.0}` with per-icon license badges shown before adding.
- **Strict exclusion of non-redistributable sources:** Automated scraping or direct installation from Flaticon (or any source prohibiting redistribution in diagram editors) is explicitly forbidden. Users with personal licenses may still upload individual files locally via the existing `DOMPurify`-sanitized Custom Icons uploader.
- **Two installation paths (PyPI-extras ergonomics):**
  - **Build/Deploy time:** Optional Docker build arg / CLI command (`INSTALL_ICON_PACKS=cloud-native,simple-icons` or `npm run icons:install cloud-native`) pre-populates `DATA_DIR/packs/`.
  - **Runtime (In-App Pack Manager):** Inside the `Icons & Assets` sidebar panel, users see available packs with exact license tags, icon counts, attribution links, and one-click **Install / Remove** buttons (stored in `DATA_DIR/packs/` on self-hosted servers, or browser IndexedDB in local-only mode).

### 2. Self-Hosted Typography (`OFL-1.1`)

- Bundle **`@fontsource/roboto`** (weights 400, 500, 700) for UI and diagram labels and **`@fontsource/roboto-mono`** (weights 400, 500, 600) for keyboard hints, coordinates, and JSON/MCP snippets — zero external font CDNs.
- Add **`OFL-1.1`** (SIL Open Font License 1.1) to the SPDX allowlist in `scripts/check-licenses.mjs` specifically for open-source font packages.

## Consequences

- Core bundle and default install stay fast, lightweight, and MIT-clean while unlocking thousands of architecture icons on demand.
- Every installed pack displays clear license and creator attribution directly in the UI and pack metadata, ensuring full CC BY-ND 4.0 and trademark compliance.
- Self-hosted Roboto ensures consistent typography across browsers, Docker deployments, and exported SVGs/PNGs.

## Verification

- `npm run check:licenses` passes with `OFL-1.1` allowlisted for font packages and 0 unapproved runtime licenses.
- Unit and integration tests verify pack manifest validation, unmodified SVG storage + attribution retention for CC BY-ND 4.0 packs, safe path containment in `DATA_DIR/packs/`, and search across installed packs.
