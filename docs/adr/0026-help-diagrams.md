# ADR 0026: Diagrams in the help

**Status:** proposed · **Date:** 2026-12-05

## Context

Some help topics are structures that a screenshot shows badly: how groups
nest inside groups ([groups and levels](../../frontend/src/help/content/en/charts/groups-and-levels.md)),
how nodes feed each other. Text diagrams in code blocks are readable but
plain. The diagram has to be:

- **readable as plain Markdown** on GitHub and in reviews, like the pages
  ([ADR 0025](0025-in-app-help.md)),
- **in both color modes** without a second file,
- **text in the repository**, reviewed and changed like the page.

Options:

- **Mermaid in fenced blocks:** GitHub draws ```` ```mermaid ```` itself; the
  app needs the library (large, but only for pages with a diagram).
- **Rendered SVG files:** no runtime dependency, but every diagram is
  stored twice (light and dark), and a tool has to render them.
- **Hand-drawn SVG:** full control, hard to review and to keep in step.

## Decision

- **Diagrams are ```` ```mermaid ```` blocks in the Markdown of a page.**
  GitHub draws them; the app draws them with Mermaid.
- **Mermaid loads lazily** with the first diagram a page shows
  (`src/help/MermaidView.tsx`, the only importer); the help, the app and
  pages without a diagram do not load it.
- **Strict security level**, so HTML and scripts in a source are not
  drawn, and the theme follows the resolved color mode.
- **If Mermaid cannot load or the source is invalid**, the page shows the
  source as code.
- **Every diagram sets `accTitle` and `accDescr`**, which become its
  accessible name and description.
- **Tests replace the drawing** (`src/test/fakeMermaid.tsx`): jsdom cannot
  lay out text. A test parses every diagram of the pages and checks the accessible title
  and description.

## Consequences

- New dependency: Mermaid, with its own dependencies. It adds chunks that
  load only with a diagram.
- Diagrams are not translated by the build or searchable beyond their
  source text, which the search indexes like other text.
- Mermaid's look is its own; it matches Graphite only through light and
  dark themes.
- Updating Mermaid can change how a diagram looks.
