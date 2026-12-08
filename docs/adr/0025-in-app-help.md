# ADR 0025: In-app help

**Status:** proposed · **Date:** 2026-12-01

## Context

The chart editor (FR-22, FR-23) and the run filter (FR-11) take some
explaining: frames, sources, run filter fields, variables. The first help
pages were written as Markdown with screenshots, but the web UI could not
show them. The help has to be:

- **hierarchical**: topics such as the nodes of the chart editor belong
  together,
- **searchable**, leading from a hit to the place it was found,
- **deep-linkable**: every page and section has a URL (FR-21) that views,
  other pages and people can link to,
- **readable as plain Markdown** on GitHub and in reviews, with links
  between pages checked by tests,
- **free for people who never open it**.

The REST API documentation (`docs/rest/`) is Markdown in the same style,
and its expression language and chart spec are the references that help
pages about derived metrics and charts need. Copying it into the help
would mean two texts to keep in step; showing it from where it is needs
the frontend build to read a folder outside `frontend/`.

Options for search:

- **MiniSearch:** ranking, prefix and fuzzy matching ready-made; about
  7 kB without dependencies.
- **Own code:** no dependency, but ranking and fuzzy matching to write and
  maintain.

## Decision

- **Pages are Markdown files in the frontend bundle**, with their images
  next to them (`frontend/src/help/content/<language>/`). They are versioned,
  reviewed and released with the app; no server endpoint. English only for
  now; another language gets its own folder and falls back to English.
- **Folders are the hierarchy and the file path is the URL**:
  `content/en/charts/nodes/source.md` is `/help/charts/nodes/source`, and
  `index.md` (or `README.md`) is the page of its folder. Nothing else to
  keep in step.
- **The REST API documentation is part of the help, without a copy**:
  `docs/rest/` is shown at `/help/rest-api` in every language, in the
  order its `README.md` links its pages, so those files need no front
  matter. The frontend image is built from the repository root for it.
- **Headings get GitHub's anchors** and links are relative `.md` links
  between files of the repository, resolved as GitHub does, so the same
  link works on GitHub and in the app: `../../../../../docs/rest/runs.md`
  from a help page is `/help/rest-api/runs`, and the REST documentation
  links help pages the same way. A link to a file the help does not show,
  such as an ADR, opens on GitHub (`main`). The search query is in the URL
  too (FR-21).
- **Views link in by named topics**, kept apart from the pages
  (`helpTopics.ts`), so a link does not load the help. Views where leaving
  would lose work, such as the chart editor, open the help in a new tab.
- **Search with MiniSearch**, one document per section, so a hit leads to
  its section. The corpus is small, so the index is built in the browser
  when the help opens.
- **Rendering as for attachments** ([ADR 0013](0013-attachment-previews.md)):
  react-markdown without the HTML in the Markdown; images only from the
  bundle.
- **Screenshots in both themes**: next to `a.png`, which pages refer to and
  GitHub shows, `a.dark.png`, which the app shows in the dark theme. A
  convention rather than markup, since the help drops HTML such as
  `<picture>`.
- **Screenshots are taken by a script** (`npm run help:screenshots`,
  Playwright) from the app with the seeded data, so both themes stay
  alike and follow changes to the UI.
- **The help replaces the app's side menu** with its own tree of pages; the
  title bar stays.
- **The help, its index and MiniSearch load lazily** when `/help` opens.
- **Tests resolve every link and image** of the pages and every topic's page
  and section, and check that files opened on GitHub exist. A link to a page not written yet must be listed as such
  (`notWrittenYet`) and is shown dashed.

## Consequences

- New dependencies: MiniSearch, and Playwright for the screenshots (dev
  only; its browser is installed by hand).
- Every screenshot is stored twice, and new screenshots need a step in the
  script. Retaking them needs the local stack with the seeded data.
- Writing help means editing Markdown in the repository, through review and
  CI.
- Every page grows the help chunk; screenshots are separate files, loaded
  when a page shows them.
- Anchors depend on heading text: renaming a heading changes its URL. The
  tests catch links inside the app, not links people saved.
- The help is the same for every deployment and not reachable through the
  API or MCP.
- The REST API documentation reads as reference for developers, not in
  the help's tone for users of the web UI. Links from help pages to it
  are long relative paths, and Vite must be allowed to read `docs/rest/`.
- A link to an ADR or another file on GitHub shows `main`, which can
  differ from the running version.
