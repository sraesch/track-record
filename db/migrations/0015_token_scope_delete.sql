-- Token scope `delete` (NFR-2, FR-9, FR-10, ADR 0029): invalidate,
-- revalidate and hard-delete runs through /api and /mcp. Like `annotate` and
-- `write`, it includes `read` but no other scope, so neither an ingestion
-- token nor an annotation token can remove results.

ALTER TYPE token_scope ADD VALUE 'delete';
