# ADR 0030: Attachment metadata

**Status:** proposed · **Date:** 2026-12-12

## Context

Harnesses take screenshots during a test, or render them afterwards, to show the state of the
system at a moment of a sample. When a series has an anomaly (the frame rate drops at second 5),
the screenshot of that moment explains it. An attachment belonged only to a run, a case execution
or a sample (FR-5, [ADR 0003](0003-attachment-storage.md)); it had no position, so nothing on a
chart led to it ([#68](https://github.com/sraesch/track-record/issues/68)).

Constraints: attachments never change (FR-6); series have an x-dimension with a unit, and units
convert within the catalogue (FR-13a); aliases, rules and conversions are the same in UI, REST
and MCP; charts compute without I/O, and the service adds what is not data
([ADR 0022](0022-chart-and-dashboard-designer.md), as for annotations).

Options for what the uploader sends:

- **A fixed anchor** (`x`, x-dimension, unit) per attachment: exact, but only for one position and
  only for files meant to be placed.
- **Free-form metadata**, a JSON object the uploader fills, with a rule that reads positions out of
  it: any file can carry what is relevant to it (logs and traces too), one screenshot can sit on
  series over time and over bytes at once. Chosen by the project owner.

Options for how it is sent: a query parameter (URL length limits, awkward encoding), a separate
request after the upload (two steps, and a file could exist without its metadata), or a header of
the upload.

## Decision

- **Metadata is a JSON object stored with the attachment** (`attachment.metadata`, `{}` by
  default). Values keep their JSON type. It is part of the attachment: it never changes and counts
  for the retry semantics, compared as JSON (key order and number spelling do not matter).
- **It is sent in the header `X-Attachment-Metadata` of the upload**, at most 4096 bytes, so the
  file and its metadata are stored in one request and one transaction. The limit keeps it within
  the header sizes of common proxies.
- **A quantity is a number or `{"value": <number>, "unit": "<unit>"}`.** An object with `value` or
  `unit` must be one, so a misspelt quantity is rejected instead of being silently ignored. Everything else is
  information.
- **The place is found by name:** a file of a sample sits on a series of that sample where its
  metadata has a quantity under the series' x-dimension whose unit converts to the series' x unit.
  No extra field binds a key to a series; the names the harness already uses for x-dimensions are
  the keys. Files of a case execution or a run have no place.
- **The server computes places, with the rule in `track-record-core::attachment`.** Unit
  conversion lives there, and REST, the web UI and MCP get the same answer: series metadata lists
  the attachments on each series, and a chart run of a `line` or `scatter` with
  `attachments: true` returns its attachments with their places on `x`, in the axis unit, after the
  sources are read. The built-in series chart sets it.

## Consequences

- A key that matches an x-dimension by accident places a file where the uploader did not mean it.
  Harnesses have to use the x-dimension names on purpose.
- Metadata cannot be corrected: a wrong time code needs a new upload under a new id.
- Only lines and dots that keep one sample (`sample.id`) show attachments; a median over samples,
  the default of the series chart, shows none. That follows from never mixing samples, but users
  have to switch to the per-sample overlay to see them.
- Positions are computed on every read; there is no index on metadata. Reads go by sample, which
  is indexed, and metadata is small.

## Left for later ADRs

- Ranges (`from`/`to`, a video clip or a trace window) and metadata changed after upload.
- Searching or filtering runs by attachment metadata.
