# ADR 0011: UI shell, component library and routing

**Status:** proposed · **Date:** 2026-11-21 · component library, shell
and color mode superseded by [ADR 0019](0019-graphite-design-system.md)

## Context

[ADR 0010](0010-frontend-scaffold.md) left the component library, layout
and routing open. The web UI has a fixed set of views (requirements,
section 4): run list and detail, comparison (FR-16), trends (FR-18),
series overlay (FR-19), definitions, derived metrics, aliases and API
tokens. Every run, case execution and analysis view needs a URL that
reproduces it, filters included (FR-21). The UI is data-heavy: tables,
filters, dialogs, forms.

## Decision

- **Component library: MUI** — superseded by Graphite
  ([ADR 0019](0019-graphite-design-system.md)). It was chosen for mature,
  accessible components for this kind of app, light and dark color
  schemes, and room to grow without a second design system.
- **React Router in data mode** (`createBrowserRouter`); tests render the
  routes with `createMemoryRouter`.
- **View state lives in the URL query string**, not component state
  (FR-21).
- **One list of views** (`src/navigation.ts`) builds both the side menu and
  the routes, so they cannot drift apart. Sub-pages keep their view
  selected in the menu.
- **Shell:** a title bar and a side menu in three sections (Analysis,
  Definitions, Administration), docked on wide screens and sliding in over
  the page on narrow ones.
- **Color mode** (system, light, dark) is a per-browser preference kept in
  `localStorage`, not view state, so it is not in the URL.
- **`PageHeader`** renders the page heading and sets the browser tab title.
- **Libraries in their own build chunks**, so they stay cached when app
  code changes.

## Consequences

- Tests run on a wide screen by default and emulate other widths where
  needed (jsdom has no `matchMedia`).
- Data access is [ADR 0012](0012-frontend-data-access.md), the charting
  library [ADR 0015](0015-charting-library.md).
