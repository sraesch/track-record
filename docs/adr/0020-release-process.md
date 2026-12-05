# ADR 0020: Release process

**Status:** proposed · **Date:** 2026-11-23

## Context

[ADR 0007](0007-image-publishing.md) decided that pushes to `main` and
`v*` tags publish images, but left open what a release is beyond "a git
tag `v*`" and how release notes are written. The repository has two
changelogs: `CHANGELOG.md` (Keep a Changelog, for operators and developers)
and `frontend/APP_CHANGELOG.md` (short, for users of the web UI, shown on
the About page). Nothing had been released, and the versions disagreed
(backend `0.1.0`, frontend `0.0.0`).

## Decision

- **Work lands on `develop`; `main` only gets `--no-ff` merges of
  `develop`**, one per release.
- **One SemVer version for the whole system** (`0.x` for now), set in the
  backend crates, the frontend package, the Helm chart
  ([ADR 0021](0021-helm-chart.md)) and, generated from the server crate,
  the OpenAPI documents and the MCP server info. The database image has no
  version of its own; its schema version is the list of applied migrations.
- **A `Prepare X.Y.Z release` commit on `develop`** sets the version
  everywhere and finalizes both changelogs. `APP_CHANGELOG.md` gets no new
  empty section, which the About page would show.
- **An annotated tag `vX.Y.Z` on the merge commit**; a tag with a `-` is a
  pre-release.
- **No extra workflow for images and chart:** the tag's CI run publishes
  them (ADR 0007, ADR 0021).
- **A GitHub Release per tag**, created once CI published the images, with
  the `CHANGELOG.md` section as notes.
- **The steps are the Claude Code skill** `.claude/skills/release/SKILL.md`,
  which also works as a checklist by hand and stops for confirmation
  before pushing and publishing.

## Consequences

- `develop` and `main` diverge by merge commits; `main` is never merged
  back, and release merges stay conflict-free as long as nothing else is
  committed to `main`.
- The release is not automated end to end; a release workflow could take
  over waiting for images and creating the release, with the skill as its
  specification.
- No script checks that all versions agree; the OpenAPI test and
  `deploy/helm/test.sh` catch some misses, and the skill lists the checks.
- `APP_CHANGELOG.md` keeps an `## Unreleased` section between releases, so
  tests must not depend on its headings.

## Left for later ADRs

A release workflow, signing images.
