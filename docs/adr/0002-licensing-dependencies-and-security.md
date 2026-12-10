# ADR-0002 Licensing, Dependency Pruning, and Security Hygiene

- **Status:** Proposed
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

The maintainer wants this fork to be as open as possible, lightweight, and secure. An initial audit of production dependencies and imports across `packages/` revealed concrete issues:

- **Proprietary runtime license:** `gsap@3.13.0` uses `"Standard 'no charge' license"` (not OSI-approved open source) and is referenced only in one dead file (`Lasso.tsx`).
- **Unclear / missing licenses:**
  - `@isoflow/isopacks@0.0.10` declares `"Varies"` because it bundles vendor cloud icons (AWS, GCP, Azure, Kubernetes) subject to vendor trademark terms.
  - `pathfinding@0.4.18` and `heap@0.2.5` are unmaintained (~10 years old) and have missing SPDX license metadata.
  - `packages/fossflow-app/package.json` and `packages/fossflow-backend/package.json` lack explicit `"license"` fields.
- **Unused or oversized dependencies:**
  - Zero imports anywhere: `recharts`, `auto-bind`, `react-hook-form`.
  - Dead file only (`Lasso.tsx`): `gsap`, `paper`.
  - Single-file trivial or abandoned wrappers: `file-saver` (1 call), `dom-to-image` (abandoned since 2017), `chroma-js` (2 calls for simple lighten/darken/alpha).
  - `react-quill-new` / `quill@2.0.3` (~270 kB + remaining low XSS advisory on HTML export) is used only for basic bold/italic/link text in node descriptions.
- **Security gaps:** Imported SVG files and rendered HTML descriptions are not sanitized against XSS.

## Options Considered

1. **Option A (Recommended) - MIT project license + automated SPDX allowlist + prune dead/non-OSI deps + decouple vendor icon packs + sanitize SVG/Markdown**
   - Pros: 100% OSI-permissive runtime dependency tree, dramatically smaller bundle, zero `npm audit` production advisories, clean separation between MIT core code and optional vendor icon packs.
   - Cons: Requires writing small, well-tested internal helpers (~40 lines A* pathfinder, ~20 lines color/download helpers) and replacing Quill with Markdown + sanitizer.
2. **Option B - Apache-2.0 for new code (with upstream MIT notices preserved) + same cleanup**
   - Pros: Adds an explicit patent grant while remaining permissive and compatible with MIT.
   - Cons: Dual-notice maintenance when touching upstream MIT files vs new modules.

## Decision

Adopt **Option A** (or **Option B** if the maintainer prefers Apache-2.0 for newly authored packages):

- **Project license:** Standardize on **MIT** across all workspace `package.json` files while preserving upstream FossFLOW and Isoflow copyright notices in `LICENSE`.
- **CI SPDX allowlist:** Fail CI if any production dependency uses a license outside `{MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, 0BSD, CC0-1.0, Unlicense}`.
- **Immediate dependency removals:**
  - Remove `gsap`, `paper`, `recharts`, `auto-bind`, `react-hook-form`, `file-saver`, and dead `Lasso.tsx`.
  - Replace `pathfinding` + `heap` with a small, tested TypeScript A* pathfinder in core.
  - Replace `chroma-js` with a small tested HSL/alpha color helper.
  - Replace `dom-to-image` with native SVG export (and canvas rasterization for PNG export).
  - Replace `react-quill-new` / `quill` with lightweight Markdown editing + sanitized rendering (`DOMPurify` + Markdown parser), eliminating the last production `npm audit` advisory.
- **Vendor icon pack decoupling:** Move `@isoflow/isopacks` behind an optional pluggable icon-pack loader (with clear attribution/brand notice in docs) and ship a clean, MIT/CC0 default icon set in core.
- **Input sanitization:** Sanitize all imported SVGs and rendered Markdown HTML with `DOMPurify` before mounting in the DOM.

## Consequences

- Production dependency tree becomes 100% OSI-permissive with zero `npm audit --omit=dev` vulnerabilities.
- Removes several megabytes of unused/legacy code and simplifies future UI overhaul.
- Requires documenting icon-pack attribution clearly and testing our internal A* pathfinder and sanitizer thoroughly.

## Verification

- Automated license-check script in CI reports 0 non-allowlisted runtime licenses.
- `npm audit --omit=dev` reports 0 vulnerabilities.
- Unit tests verify A* pathfinding parity, color utilities, and XSS stripping on malicious SVG/Markdown fixtures.
