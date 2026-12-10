# ADR-0001 Tooling, Testing, and CI/CD Quality Gates

- **Status:** Accepted
- **Date:** 2026-12-10
- **Decision Makers:** Maintainer

## Context

The repository currently uses a fragmented, aging toolchain:

- ESLint 8 with `eslint-config-airbnb` (deprecated, pulls in `rimraf@3`, `glob@7`, `inflight`, `@humanwhocodes/*`, and 32 dev-only `npm audit` findings).
- Jest 29 + `ts-jest` + `jsdom@21` (pulls in deprecated `abab` and `domexception`, slow TS transpilation, no coverage config or E2E suite).
- Two different bundlers (`webpack` for `fossflow-lib`, `rsbuild` for `fossflow-app`).
- No comprehensive PR quality gate enforcing type checking, linting, formatting, coverage, browser E2E regressions, license compliance, or SemVer releases.

The maintainer's baseline in Python is `pytest`, `pytest-cov`, `mypy`, and `ruff`, prioritizing correctness-focused testing and fast, zero-bloat feedback loops.

## Options Considered

1. **Option A (Recommended) - Biome + Strict TypeScript + Vitest (V8 coverage) + Playwright + GitHub Actions + Changesets/release-please**
   - Pros: Biome (Rust) replaces ESLint 8 + Prettier + ~15 legacy Airbnb packages in one fast binary and eliminates nearly all dev deprecation/audit noise. Vitest runs TS/ESM natively with built-in V8 coverage and Jest-compatible assertions. Playwright catches real DOM/SVG/canvas interaction bugs.
   - Cons: One-time migration of `.eslintrc` + `.prettierrc` to `biome.json` and `jest.config.js` to `vitest.config.ts`.
2. **Option B - Upgrade ESLint 9 flat config + Prettier + Jest 30**
   - Pros: Familiar legacy ecosystem.
   - Cons: Heavier dependency tree, `eslint-config-airbnb` has no ESLint 9 release, Jest 30 still pulls in `glob@13` and slower CJS/TS transforms.

## Decision

Adopt **Option A**:

- **Linting and formatting:** Replace ESLint 8 + Prettier with **Biome** (`biome check` in CI, `biome check --write` locally).
- **Type checking:** Enforce `tsc --noEmit` across all workspaces with `strict: true` and `noUncheckedIndexedAccess: true` (enabled incrementally per package if needed during refactor).
- **Unit and integration testing:** Migrate from Jest to **Vitest** with `@vitest/coverage-v8` and React Testing Library. Focus test suites on invariants, geometry math, reducers, schema validation, and interaction state machines rather than vanity line counts.
- **Browser E2E and regression testing:** Add **Playwright** covering core canvas workflows (zone drawing, node placement, custom PNG import, connector creation, rectangle resize, undo/redo, JSON/SVG export).
- **CI/CD (GitHub Actions):** Run on every PR to `main`: Biome check, `tsc --noEmit`, Vitest + coverage report, full workspace build, Playwright E2E, `npm audit --omit=dev`, and SPDX license allowlist check.
- **Versioning and releases:** Enforce Conventional Commits in PR checks and automate SemVer releases + `CHANGELOG.md` via `release-please` (or Changesets if publishing multiple npm packages independently).
- **Default branch:** Switch default branch from `master` to `main` and enable branch protection requiring PRs and green CI.

## Consequences

- Eliminates virtually all `npm install` deprecation warnings and dev-only `minimatch`/`glob` audit findings.
- Cuts local lint + test feedback cycles to a few seconds.
- Requires one-time migration of existing Jest tests (`jest.fn` -> `vi.fn`) and CI workflows.

## Verification

- `npm run check` (Biome + `tsc --noEmit`), `npm test` (Vitest + coverage), `npm run test:e2e` (Playwright), and `npm run build` all pass cleanly in CI on every PR.
- `npm install` produces zero deprecation warnings from our lint/test toolchain.
