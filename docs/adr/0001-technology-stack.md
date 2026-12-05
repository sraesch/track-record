# ADR 0001: Technology stack

**Status:** accepted · **Date:** 2026-11-21

## Context

The requirements fix Kubernetes + Helm, a relational database, an OpenAPI
REST API, an MCP server and a web UI, but not languages or tooling. The
hard parts are query-time computation over many series (NFR-5, NFR-6) and a
derived metric DSL that is safe and identical in UI, API and MCP (FR-17a).

## Decision

- **PostgreSQL, tested with pgTAP.** It fits the relational, versioned
  model; `jsonb` keeps parameter types; constraints and triggers can
  enforce immutability (FR-6), and pgTAP tests those guarantees directly.
- **Rust for all backend services** (REST API, MCP server, jobs), tested
  with `cargo test`. Fast, predictable series processing and a natural fit
  for a safe DSL; one language lets API and MCP share the same query layer.
- **TypeScript (strict), React and Vite, tested with Vitest.** A mainstream
  stack for a data-heavy UI; Vitest reuses the Vite config.
- **react-i18next from day one.** Retrofitting translations is expensive.

## Consequences

- No hard-coded user-facing strings in components.
- Frontend API types are generated from the OpenAPI spec.
- Development and CI need both a Rust and a Node.js toolchain.

## Left for later ADRs

- Still open: cache strategy, UI languages beyond English.
- Decided since: series and attachment storage
  ([ADR 0002](0002-series-storage.md), [ADR 0003](0003-attachment-storage.md)),
  CI ([ADR 0005](0005-ci.md)), backend crates
  ([ADR 0008](0008-backend-service.md)), DSL
  ([ADR 0009](0009-derived-metric-dsl-and-analysis.md)), frontend layout and
  tooling ([ADR 0010](0010-frontend-scaffold.md)), charting library
  ([ADR 0015](0015-charting-library.md)).
