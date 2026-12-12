# ADR review checklist

Could a contributor or an agent understand what was decided and why without the original
conversation?

## Context

- Are the problem and its trigger clear?
- Are the constraints named, with links to the requirements (FR-n, NFR-n) and related ADRs?
- Are the options ones that were really considered, each with what speaks for and against it?
- Can a reader follow the terms without knowing the conversation?

## Decision

- Is every choice explicit, with its reason?
- Are scope and non-goals clear?
- Is it free of implementation detail that lives in code (UI specs, file-by-file plans)?

## Consequences

- Are the accepted costs, limits and risks stated?
- Is nothing repeated from the Decision?

## Format

- `# ADR NNNN: Title`, the next free number, file name `NNNN-title.md` in `docs/adr/`?
- Status line `**Status:** proposed · **Date:** YYYY-MM-DD`?
- No placeholders, no empty optional sections, no front matter?
- Is the replaced ADR, if any, marked in its status line, and do both link each other?
- Does `CLAUDE.md` link the ADR where its area is described?
- Was `docs/requirements.md` updated if the decision changes a requirement?

Fix gaps from the available evidence. If a reason is missing, ask the user. Don't invent
alternatives, and don't pad the ADR to fill the template.
