---
name: adr
description: Write, update or consult the Architecture Decision Records of track-record in docs/adr/. Use when the user asks for an ADR, when a design decision with real alternatives comes up that later work has to follow (a dependency, a storage, schema or API shape, a process, a rule across layers), when a planned change would contradict an ADR, or when a decision in an ADR is replaced. Not for bug fixes, UI tweaks or details that live in code.
---

# ADRs in track-record

An ADR records **what was decided and why**, so that a later reader, human or agent, understands
it without the conversation it came from. Keep it as short as the decision allows: short bullets,
no wall of text. Implementation detail lives in the code, the plan in the issue, verification in
the pull request.

## When to write one

- A decision with real alternatives that later work has to follow: a dependency or library,
  storage, the shape of the schema or an API, a process (CI, releases), a rule across layers.
- Not for bug fixes, UI tweaks, refactorings or choices confined to one module. If an ADR already
  covers the area, reference or update it instead of adding one.
- If the user asked for the ADR, write it. If the decision came up while working on something
  else, propose an ADR and ask before writing or changing one.
- If the decision changes a requirement, change [docs/requirements.md](../../../docs/requirements.md)
  in the same change; it stays the source of truth for scope.

## Consult before changing

- Before changing an area that an ADR governs, read that ADR in full. `CLAUDE.md` links the ADR
  of each area.
- If the change would contradict an ADR, stop and tell the user which ADR and which point. Never
  diverge silently. An explicit request to change the decision is the go-ahead to update or
  replace the ADR along with the code.
- Cite the ADR and the requirement IDs (`FR-n`, `NFR-n`) in commits and pull requests.

## Write a new ADR

1. Read the related ADRs, the requirements the decision touches and the code it affects.
2. Take the problem, the chosen option, the alternatives and the accepted costs from the request
   or discussion. Ask only about material gaps. Never invent alternatives or reasons.
3. Create the file from [template.md](template.md) with the next number and today's date:

   ```bash
   .claude/skills/adr/new-adr.sh "Dashboard grid"   # creates docs/adr/NNNN-dashboard-grid.md
   ```

4. Fill it in. Remove every placeholder and each optional section you don't need.
5. Check it against [review-checklist.md](review-checklist.md) and fix what the evidence allows.
6. Link the ADR in `CLAUDE.md` where its area is described (and under "Tech stack" for a new
   dependency), in a line or two.

### Format

Follow the existing ADRs. [ADR 0002](../../../docs/adr/0002-series-storage.md) is a good model of
length and tone.

- Title `# ADR NNNN: Title`, a noun phrase like the others ("Dashboard grid", "Metrics without
  versions").
- Status line `**Status:** proposed · **Date:** YYYY-MM-DD`. A new ADR is `proposed`; set
  `accepted` only when the user says so.
- **Context:** the problem and why it comes up now, the constraints, links to the requirements and
  ADRs it touches, and the options considered with what speaks for and against each.
- **Decision:** bullets, each starting with the choice in bold, then the reason.
- **Consequences:** the costs, limits and risks accepted with the decision. Don't repeat the
  Decision.
- Optional: **When to revisit** (measurable triggers), **Left for later ADRs**.
- Links: relative (`[ADR 0017](0017-derived-metrics-without-versions.md)`), requirements by ID
  (`FR-17`), issues and pull requests as full GitHub links.
- Leave out: front matter, implementation plans, checklists, file-by-file detail and UI specs
  (pixel sizes, CSS techniques, focus handling, key bindings). Name a file only when a rule
  depends on it, e.g. "only `GraphCanvas.tsx` imports React Flow".

## Update an existing ADR

An ADR describes the decision as it currently stands.

- Feature work does not add to an ADR unless it changes a decision. Put the non-obvious reasons
  behind code into comments in the code.
- **Changed decision:** edit the Decision and Consequences. Keep the reasoning in the Context; if
  it no longer holds, say briefly what changed and why.
- **Replaced decision:** write a new ADR that links the old one in its Context. Add the
  replacement to the old ADR's status line, as ADR 0009 and 0011 do:
  `**Status:** proposed · **Date:** 2026-11-21 · <what> superseded by [ADR NNNN](NNNN-title.md)`,
  and note it where the old ADR describes the replaced part. Never delete or renumber ADRs.
- Don't rewrite an ADR only to shorten it unless the user asks.
- Update the `CLAUDE.md` lines that summarize the decision.
