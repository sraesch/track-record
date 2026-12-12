# Frontend

Web UI for Track Record: TypeScript (strict), React, Vite, Vitest and
react-i18next, with the Graphite design system and React Router. Setup
decisions are in [ADR 0010](../docs/adr/0010-frontend-scaffold.md), routing in
[ADR 0011](../docs/adr/0011-ui-shell.md), the design system, icons and fonts
in [ADR 0019](../docs/adr/0019-graphite-design-system.md).

## Adding a view

1. Add an entry to `src/navigation.ts` (id, path, icon); it appears in the
   side menu and gets a route.
2. Add `nav.items.<id>` and `pages.<id>.description` to the locale file.
3. Replace its `PlaceholderPage` route in `src/routes.tsx` with the page.
   Pages start with `<PageHeader>`; view state goes into the URL (FR-21).

## Layout

```
frontend/
  index.html            Vite entry
  src/main.tsx          Bootstraps React, i18n and the router
  graphite/             The Graphite design system (vendored, imported as
                        @graphite/react; local changes in its README)
  src/App.tsx           Color mode, icon and router providers
  src/routes.tsx        All routes (React Router)
  src/navigation.ts     Side menu entries; routes are built from them
  src/ui/               What the app adds to Graphite: dialog, alert,
                        select and comboboxes, tooltip, buttons with
                        Lucide icons, chips, table, progress, color mode
  src/layout/           Title bar, side menu, color mode menu
  src/pages/            Shared page parts: header, sections, dialogs, search
                        field, placeholders
  src/api/              API client; schema.d.ts is generated (do not edit)
  src/runs/             Run list: filters in the URL, table, queries;
                        test case parts shared by the run views
  src/runs/detail/      Run detail: overview, tags, annotations, case
                        executions (filters in the URL), attachments,
                        invalidation and deletion
  src/runs/case/        Case execution: overview, parameters, test case
                        tags and annotations, device details,
                        measurements per sample, derived metric
                        values, a chart per series metric, attachments
  src/aliases/          Aliases (FR-14): list with filters in the URL,
                        add, change, remove and set again; typed
                        parameter values
  src/suites/           Suites & scenarios (FR-7): list and selected
                        definition with its versions and what each
                        changed; the test cases of a scenario version
                        with their tags and annotations; tab, search and
                        selection in the URL
  src/metrics/          Metrics (FR-7, FR-13a): one definition per metric
                        (no versions, ADR 0018) with edit, rename and
                        delete; unit catalogue by quantity, custom units;
                        tab and search in the URL
  src/derived/          Derived metrics (FR-17): list and selected metric
                        with uses and users, rename and delete; editor
                        that creates a metric or changes one in place (no
                        versions, ADR 0017),
                        with live validation and a preview on a case
                        execution; their values on the case execution page
  src/tokens/           API tokens (NFR-2): list, create with a scope
                        (the secret is shown once), revoke; revoked
                        tokens on request, in the URL
  src/dsl/              The DSL editor (CodeMirror, ADR 0016, lazily
                        loaded) and its tokenizer and completion
  src/tags/             Tag editor shared by runs and test cases
  src/annotations/      Annotation list and editor shared by runs and
                        test cases
  src/charts/           Charts (ECharts, ADR 0015): lazily loaded <Chart>,
                        colors from Graphite's chart tokens
  src/charts/editor/    Chart editor (FR-23, ADR 0024): pure spec model
                        (model/), node forms (forms/), the React Flow
                        canvas (graph/, lazily loaded) and the preview
  src/attachments/      Attachment previews (dialog and own page): images,
                        Markdown, JSON, text
  src/format.ts         Dates, durations and commits for display
  src/i18n/             i18next setup, typed keys, locale files
    locales/en/         English translations (JSON, one file per namespace)
  src/test/setup.ts     Vitest setup: jest-dom matchers, i18n, cleanup
  src/test/viewport.ts  setViewportWidth(): screen width for useMediaQuery
  src/test/api.ts       mockApi(): fake UI API for tests (stubs fetch)
  src/test/render.tsx   renderApp(path): the whole app on a memory router
  src/test/fakeChart.tsx  Stands in for the canvas chart (jsdom has none)
  src/test/fakeDslEditor.tsx  Stands in for CodeMirror (a text area)
  src/test/fakeGraph.tsx  Stands in for the editor's React Flow canvas
  tools/openapi/        Generator for src/api/schema.d.ts (own package, TypeScript 5)
  vite.config.ts        Vite and Vitest config, dev proxy to the backend
  test.sh               lint, type check, tests and build (what CI runs)
  scripts/seed.ts       Test data for UI development (npm run seed)
  scripts/help-screenshots/    Screenshots of the help, light and dark (npm run help:screenshots)
  Dockerfile            Image: nginx serving the build, proxying /ui/api
  nginx.conf.template   nginx config (TR_UI_API_UPSTREAM substituted at start)
```

## Commands

Needs Node.js 24 (see `.node-version`). Run in `frontend/`:

```bash
npm ci                # install from the lockfile
npm run dev           # dev server on http://localhost:5173
npm test              # Vitest, once
npm run test:watch    # Vitest in watch mode
npm run lint          # oxlint
npm run typecheck     # tsc
npm run build         # type check and production build into dist/
npm run generate:api  # regenerate src/api/schema.d.ts from backend/openapi/ui.json
```

Or everything CI checks, from the repository root:

```bash
frontend/test.sh
```

Arguments after `--` go to `vitest run`, e.g. `frontend/test.sh -- App`.

## Backend in development

The dev server proxies `/ui/api` to the backend's UI port at
`http://localhost:8081` (see [backend/README.md](../backend/README.md)).
Point it elsewhere with `TR_UI_API_URL=http://host:port npm run dev`.

To try the UI against the whole stack in local Kubernetes, see
[deploy/local/](../deploy/local/README.md).

## Test data

`npm run seed` fills an empty database with realistic, deterministic test
data through the public APIs, as a harness and a user would. It talks to the
local stack by default (`deploy/local/forward.sh`); for a server started with
`cargo run`, pass its ports:

```bash
npm run seed -- --ui http://localhost:8081 --api http://localhost:8080
```

It covers the cases the UI has to show, over 30 days from day 0
(2026-10-22) to day 29 (2026-11-20):

| What | Where |
|---|---|
| 30 nightly runs (`streaming-nightly`): 3 devices × 2 models × 2 bandwidths × 2 pipelines, warmup + 3 samples, `loaded` and `fps` series | every day |
| CI `smoke` runs on feature branches, scalar metrics only | weekdays |
| Regression in `pipeline=meshopt` load time, then fixed | days 12–17 |
| Shared environment change (backend `hub 2.4.0`) | from day 15 |
| Device detail change (Pixel on Android 16), marked in trends | from day 20 |
| Release tags `v1.4.0`, `v1.5.0` (runs tagged `release`) | days 0, 21 |
| Smaller downloads with `pipeline=draco` | from day 22 |
| New scenario version (`orbit-v2`): trends start over | from day 24 |
| Failed run with partial data and `harness.log` | day 9 |
| Invalid run (excluded from analysis by default) | day 13 |
| Corrected (superseded) case execution | day 27 |
| Experiment run on `feature/adaptive-lod` (manual), to compare | day 26 |
| Run left `running`; aborted by the stale timeout (1 h) | after day 29 |
| Incomplete loads (Pixel, city block, 20 Mbit/s): `load_time` missing, `derived.time_to_full` has no value | some samples |
| Aliases: device `pixel8-lab1` → `pixel-8-lab-1` (days 0–6), parameter `meshopt-v1` → `meshopt` (days 0–4) | |
| Derived metrics `throughput`, `time_to_90`, `time_to_full`, `steady_fps` (uses `derived.time_to_90`), `load_stall` | |
| Tags, run/test case/point-in-time annotations, attachments (log, Markdown, JSON, an SVG chart) | |

The script creates a temporary `write` token and revokes it at the end. It
refuses to seed a database twice; start from an empty one
(`deploy/local/down.sh`, `up.sh`).

## Writing help pages

The help ([ADR 0025](../docs/adr/0025-in-app-help.md)) is Markdown in
`src/help/content/en/`. [Source](src/help/content/en/charts/nodes/source.md)
is the model for the pages of the chart editor.

**Where.** One page per node type, `charts/nodes/<type>.md` (`_` becomes
`-`: `select-latest.md`), sorted by `order:` in the palette's order. What
several nodes share has its own page in `charts/` (groups and levels,
visualizations, variables). Images go to `images/` next to the page and
are named after it: `filter-conditions.png`.

**Diagrams** are ```` ```mermaid ```` blocks ([ADR 0026](../docs/adr/0026-help-diagrams.md)):
GitHub draws them too, the app draws them in the color mode. Give each
`accTitle` and `accDescr`; a test parses every block and checks both. Mermaid
decides the layout, so check the result in the app (`npm run dev`) in both
modes.

**Outline of a node page.** Leave out what a node has nothing to say about.

1. `# <Name>` and a short introduction: what the node is for, what it
   takes and what it gives, in terms of [frames](src/help/content/en/glossary.md#frame).
2. `## Add a <name>`: where it sits in a chain, what to connect.
3. `## Settings`: a table of the settings, then a `###` section per
   setting in the order of the form, with what each value does, its
   default, and the problems the editor reports.
4. `## What a <name> produces`: frames, points, columns, attributes and
   levels, with an example on the seeded data.
5. `## Use variables`: which settings a variable can stand for, and of
   which type.
6. `## Limits`, `## In the chart's JSON` (the node as `docs/rest/chart-spec.md`
   writes it) and `## Next steps` (the nodes that usually follow).

**Tone.** Speak to the reader (`you`), in short sentences and plain words.
Name settings, buttons and messages exactly as the app shows them, in
bold. Explain why one would use a setting, not only what it does. Examples
use the seeded data (`npm run seed`; `describe()` in `scripts/seed.ts`):
suite `streaming-nightly`, device `pixel-8-lab-1`, metrics such as
`load_time` and `series.fps`. Link a term to the
[glossary](src/help/content/en/glossary.md) the first time a page uses it.

**Facts.** What a node does is in [the chart spec](../docs/rest/chart-spec.md)
("Nodes", "Visualizations", "Variables", "Format 1", "Evaluation"); its
settings, their sections on the node and the variables each takes are in
`src/charts/editor/model/catalogue.ts`; labels and help texts in
`src/i18n/locales/en/common.json`. **Never guess what the app does: try it
in the running app** (`npm run dev` on the seeded stack) and describe what
you saw. If the app and the spec disagree, report it instead of choosing.

**Screenshots.** Take every image with a module in
`scripts/help-screenshots/pages/` (one per page), never by hand. Crop to
what the text is about; show the window only to give an overview. The alt
text says what the picture shows, values included, for readers who cannot
see it. Check both themes before committing.

**Links.** Relative `.md` links, which work on GitHub too. The REST API
documentation in `docs/rest/` is part of the help (`/help/rest-api`):
link it by its path in the repository, e.g.
`../../../../../docs/rest/derived-metrics.md#expression-language` from a
page in `content/en/`. Links to other files of the repository, such as
ADRs, open on GitHub. Views of the
app link to a page or section through a topic in `src/help/helpTopics.ts`;
renaming a heading changes its anchor, and `npx vitest run src/help` finds
links, sections and images that no longer exist.

## Help screenshots

The images of the help (`src/help/content/`) come in pairs: `a.png` for the
light theme, which pages refer to and GitHub shows, and `a.dark.png`, which
the app shows in the dark theme. A test fails when one of a pair is missing.
`npm run help:screenshots` takes them all again from the app with the seeded
data, so they follow changes to the UI:

```bash
npx playwright install chromium            # once
npm run dev                                 # the app with this code, on the local stack
npm run help:screenshots                    # all images, both themes
npm run help:screenshots -- source-metric   # only these
npm run help:screenshots -- --page source   # only the images of one page
```

Each page with screenshots has a module, `scripts/help-screenshots/pages/<page>.ts`,
that lists its images with the chart each shows and what to crop; `main.ts`
finds the modules by itself and `lib.ts` has what they share (charts on the
seeded data, driving the editor, cropping). Look at the images before
committing them.

## Image

```bash
docker build --file frontend/Dockerfile --tag track-record-frontend .   # from the repository root
```

CI publishes it for `linux/amd64` and `linux/arm64` as
`ghcr.io/<owner>/track-record-frontend`
([ADR 0014](../docs/adr/0014-server-and-frontend-images.md)). The app is
built once on the build machine's platform; only the nginx stage differs.
The build context is the repository root, because the help shows the REST
API documentation from `docs/rest/`; `Dockerfile.dockerignore` sends only
`frontend/` and `docs/rest/`.

nginx on port 8080 serves the app and proxies `/ui/api` to
`TR_UI_API_UPSTREAM` (default `http://server:8081`). The upstream host must
resolve when nginx starts.

## Translations

Every user-facing string comes from a locale file; components use
`useTranslation()` and never hard-code text. Keys are typed, so
`t('app.nmae')` fails the type check. Add a string by adding its key to
`src/i18n/locales/en/common.json` (and to every other language once there
are more; a test checks that all languages have the same keys).
