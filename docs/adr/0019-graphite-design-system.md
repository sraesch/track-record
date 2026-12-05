# ADR 0019: Graphite design system instead of MUI

**Status:** proposed · **Date:** 2026-11-23

## Context

[ADR 0011](0011-ui-shell.md) chose MUI. The web UI is a dense, data-heavy
desktop tool: tables, filters, charts, dialogs. MUI's Material look is
roomy and generic, and its styling (Emotion, `sx`) spreads design
decisions over every component.

**Graphite** is a design system made for this kind of app: dark first with
a light theme from the same tokens, compact text and rows, a chart palette
tuned for color-vision deficiencies. It comes as a small React library
(`@graphite/react`) styled with plain CSS over design tokens. Its source of
truth is the design system project; the library is not published to a
registry.

Graphite lacks what the app needs in places: modal dialogs, alerts,
editable comboboxes, progress, removable chips, a text area and an icon set
beyond its 28 icons.

## Decision

- **Graphite replaces MUI entirely**; MUI and Emotion are removed.
- **Vendored source** in `frontend/graphite/`, imported as
  `@graphite/react` through a path alias: no build step or tarball, and the
  Docker build context contains it. Local changes are kept few and listed
  in `frontend/graphite/README.md`, so a new upstream version can be copied
  over and the changes applied again.
- **What the app adds lives in `src/ui/`** on Graphite's tokens and
  classes. Popups render into `<body>`, so tables and dialogs do not clip
  them; Graphite's inline `Select`, `Menu` and `Tooltip` are used only
  where nothing clips them. Components that prove themselves are
  candidates for the design system.
- **Icons: Lucide** (`lucide-react`), which Graphite names as its full icon
  set; imported by name and tree-shaken.
- **Geist fonts bundled** with the app instead of Google Fonts, so the UI
  makes no third-party requests.
- **Plain CSS:** Graphite's classes and tokens, `ui-` helpers and one CSS
  file per area with `tr-<area>-` classes. No CSS-in-JS, no CSS modules.
- **The shell is composed from Graphite's shell classes**, not its
  `AppShell`, because the menu must leave the page on narrow screens.
- **Charts stay ECharts** ([ADR 0015](0015-charting-library.md)), with
  colors from Graphite's chart tokens: Graphite's SVG charts cannot draw
  thousands of points per line with their own x values. The expression
  editor ([ADR 0016](0016-expression-editor.md)) uses Graphite's CSS
  variables.

## Consequences

- Every page was restyled; tests query by role and name and barely
  changed, since Graphite and `src/ui` keep the roles MUI had.
- More components are ours to maintain (`src/ui`), notably the comboboxes
  and the dialog's focus handling.
- Updating Graphite means copying it again and re-applying the listed
  changes; the type check shows what broke.
