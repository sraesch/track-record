# ADR 0007: Publishing container images to GHCR

**Status:** proposed · **Date:** 2026-11-21

## Context

The database image `track-record-db` is checked in CI
([ADR 0006](0006-database-image.md)) but not published, and a Kubernetes
deployment (NFR-1) needs it in a registry. [ADR 0005](0005-ci.md) left the
registry, image tags and release versioning open. The repository is public
on GitHub.

## Decision

- **GitHub Container Registry**, `ghcr.io/<owner>/track-record-db`. CI logs
  in with the workflow's `GITHUB_TOKEN`; no extra secrets.
- **Publishing is a CI job** that runs only for pushes, after the tests and
  image checks passed. Pull requests never publish.
- **Triggers:** pushes to `develop` and `main`, and version tags `v*`
  (SemVer).
- **Tags:**

  | Push | Image tags |
  |---|---|
  | `develop` | `develop`, `sha-<short>` |
  | `main` | `main`, `latest`, `sha-<short>` |
  | tag `v1.2.3` | `1.2.3`, `1.2`, `sha-<short>` |

  `sha-<short>` and `1.2.3` never change; deployments pin one of those.
- **One multi-platform image** for `linux/amd64` and `linux/arm64`.
- **Least privilege:** only the publish job gets `packages: write`. All
  actions are pinned to commit hashes, as ADR 0005 requires once a job can
  write.
- **Cleanup after every publish** (`.github/scripts/cleanup-images.sh`):
  of the images with a `sha-` tag, the newest 10 are kept; older ones are
  deleted if `sha-` tags are their only tags. An index is deleted with its
  children, never a child that a kept image references; other untagged
  versions are left alone, since they may belong to a running publish.
- **Our own cleanup script** (gh, curl, jq) rather than a third-party
  action, so no outside code holds the delete permission.

## Consequences

- Rolling back further than 10 builds means using a release or rebuilding
  from the commit.
- Cleanup runs one at a time (concurrency group). A delete that fails
  halfway can leave untagged children; they are harmless and can be
  deleted by hand.
- The published image is not byte-identical to the one the checks tested
  (different builder, two platforms); both come from the same commit and
  Dockerfile.
- Pinned actions don't update themselves; update the hashes deliberately
  (Dependabot can).
- A new package starts private on GHCR; it must be made public, or cluster
  pulls need credentials.
- Releases are [ADR 0020](0020-release-process.md); the server and frontend
  images are published the same way since
  [ADR 0014](0014-server-and-frontend-images.md).
