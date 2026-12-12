# ADR 0010: Frontend scaffold

**Status:** proposed · **Date:** 2026-11-21

## Context

[ADR 0001](0001-technology-stack.md) fixes TypeScript (strict), React,
Vite, Vitest and react-i18next for the web UI, but left the repo layout,
package manager and tooling open. The UI talks to the backend's UI port
(`/ui/api`, [ADR 0008](0008-backend-service.md)), which sits behind the
auth proxy and needs no tokens.

## Decision

- **One Vite app in `frontend/`**, next to `backend/` and `db/`; no
  monorepo tooling or workspaces.
- **npm with a checked-in lockfile**, installed with `npm ci`; Node.js
  version in `frontend/.node-version` (24, the current LTS).
- **Scaffold from `create-vite` `react-ts`**, with TypeScript `strict` and
  `noUncheckedIndexedAccess`.
- **oxlint**, as the template ships it, with the `react`, `typescript`,
  `oxc`, `vitest` and `jsx-a11y` plugins; warnings fail the check.
- **i18n with bundled JSON locales** (`src/i18n/locales/<lng>/<ns>.json`),
  so translations are there on the first render and in tests. Keys are
  typed, so an unknown key fails `tsc`; a test checks that every language
  has the same keys. English only for now.
- **Vitest with jsdom and Testing Library**, tests next to the code as
  `*.test.ts(x)`, globals off.
- **One check command**, `frontend/test.sh` (install, lint, type check,
  tests, build), which CI runs ([ADR 0005](0005-ci.md)).
- **Same-origin relative URLs:** the Vite dev server proxies `/ui/api` to a
  local backend, and in the image nginx proxies it to the server's UI port
  without buffering, so streamed results pass through (NFR-7). nginx falls
  back to `index.html` for client-side routes (FR-21).
- **`deploy/local/`** runs database, server and UI on Docker Desktop
  Kubernetes with plain manifests, for trying the UI; it is not a
  deployment format.

## Consequences

- "No hard-coded user-facing strings" is enforced by review, not by lint:
  `eslint-plugin-i18next` loads as an oxlint JS plugin but reports nothing.
  Revisit when oxlint's JS plugin support matures, or switch to ESLint.
- Adding a language means a locale folder and registering it; the key test
  catches missing translations.
- Routing and the component library are
  [ADR 0011](0011-ui-shell.md), data access
  [ADR 0012](0012-frontend-data-access.md), charts
  [ADR 0015](0015-charting-library.md), images
  [ADR 0014](0014-server-and-frontend-images.md).
