# ADR 0025: In-app help

**Status:** proposed · **Date:** 2026-12-01

## Context

The chart editor (FR-22, FR-23) and the run filter (FR-11) take some
explaining: frames, sources, run filter fields, variables. The first help
pages were written as Markdown with screenshots
(`frontend/src/help/content/en/`), but the web UI could not show them. The
help has to:

- be **hierarchical**: topics such as the nodes of the chart editor belong
  together,
- be **searchable**, and lead from a hit to the place it was found,
- have **deep links**: every page and section has a URL (FR-21) that views
  of the app, other pages and people can link to,
- stay readable as plain Markdown (on GitHub and in reviews), and be
  checked by tests, so links between pages do not rot,
- cost nothing for people who never open it.

## Decision

**Markdown in the bundle.** Pages are Markdown files under
`frontend/src/help/content/<language>/`, with their images next to them.
`src/help/content.ts` loads them with `import.meta.glob` (text, image URLs)
and builds pages, sections and the tree. They are versioned and released
with the app; there is no server endpoint. English is the only language;
other languages get their own folder and fall back to English per language.

**Folders are the hierarchy.** The path of a file is its URL under `/help`:
`index.md` is the page of its folder, `content/en/charts/nodes/source.md` is
`/help/charts/nodes/source`. A folder without `index.md` lists its pages.
Optional front matter (`order:`, `title:`) sorts a page among its siblings
and overrides its title; otherwise the first `# ` heading is the title.

**Deep links.** Headings get the anchors GitHub gives them (lower case,
punctuation dropped, spaces as dashes, repeats numbered), so the same
`[text](../glossary.md#frame)` works on GitHub and in the app:
`/help/glossary#frame`. Relative `.md` links become links in the app,
absolute paths (`/charts`) lead to views of the app, links with a scheme
open in a new tab. The help scrolls to and focuses the section of the URL.
Search lives in the URL too (`/help?q=...`). Views link into the help
through `<HelpLink topic=...>`; the topics are named in
`src/help/helpTopics.ts`, apart from the pages, so a link does not load
them. Views where leaving would lose work (the chart editor) open the help
in a new tab.

**Search with MiniSearch.** One document per section (page title,
heading, plain text), searched in the browser with prefix matching, light
fuzzy matching for longer words and all words required; page titles weigh
most, then headings. A hit leads to its section. MiniSearch (about 7 kB,
no dependencies) was chosen over own code for ranking and fuzzy matching;
the corpus is small, so the index is built when the help opens.

**Rendering.** react-markdown with remark-gfm, as for attachments
([ADR 0013](0013-attachment-previews.md)): HTML in the Markdown is dropped,
never rendered. Images come from the bundle only.

**Layout.** The help has no side menu of the app: its own tree of pages
takes that place, and the page gets the width. The title bar stays, with
the way home and to the help.

**Loading.** `HelpPage` loads `HelpView` lazily; the pages, the index and
MiniSearch (chunk `help`) come with it, the Markdown renderer with its own
chunk.

**Checks.** `contentLinks.test.ts` resolves every link and image of every
page; a link to a page that does not exist fails unless the page is listed
as not written yet, and then it is shown dashed. `helpTopics.test.ts`
checks that every topic's page and section exist.

## Consequences

- Writing help is editing Markdown in the repository and goes through
  review and CI; a renamed heading that breaks a link fails a test.
- Every page grows the help chunk; screenshots are separate files, loaded
  when a page shows them.
- Anchors depend on heading text: renaming a heading changes its URL.
  Topics and the link test catch the links inside the app, not links that
  people saved.
- No server is involved, so the help is the same for every deployment and
  not reachable through the API or MCP.
