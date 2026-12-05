# ADR 0013: Attachment previews in the web UI

**Status:** proposed · **Date:** 2026-11-22

## Context

Runs, case executions and samples carry attachments: screenshots, logs,
reports, environment dumps (FR-5). Downloading every file to look at it is
slow work for a screenshot or a short report.

The backend serves attachment content only as a download
(`Content-Disposition: attachment`, `CSP: sandbox`, `nosniff`), and
uploaded HTML must never be rendered inline
([ADR 0003](0003-attachment-storage.md)). Uploads come from the harness
(`write` tokens), so their content is not fully trusted.

## Decision

- **The app renders previews itself** from the content URL; the backend is
  unchanged. Every file can still be downloaded.
- **Only safe renderings, chosen by content type** (by extension for
  generic types):
  - **Images** in an `<img>`, where scripts in an SVG never run.
  - **Markdown** with `react-markdown` and `remark-gfm`, without its HTML,
    with sanitized links and without loading images, so a report cannot
    make the browser fetch from elsewhere.
  - **JSON** pretty-printed and highlighted by our own tokenizer, as React
    text, never HTML.
  - **Other text** as uploaded, in a monospace block.
  - **Everything else, HTML in particular,** only downloaded.
- **Size limits** for text previews (1 MB) and highlighting; larger files
  are only downloaded.
- **Thumbnails are the full image scaled down**, loaded lazily; the backend
  makes none.
- **A preview is a dialog over the run's page and has a page of its own**
  (`/runs/:runId/attachments/:id`); both are in the URL (FR-21).
- **The Markdown renderer is its own lazily loaded chunk**, loaded only
  when a Markdown file is opened.

## Consequences

- New dependencies: `react-markdown` and `remark-gfm` with the unified and
  micromark packages they build on.
- A run with many large screenshots loads them in full for the thumbnails,
  as they scroll into view.

## When to revisit

Thumbnails make the attachment list slow (then the backend should store
small versions at upload), or other types (PDF, CSV as a table, traces)
need a preview.
