# ADR 0014: Publishing the server and frontend images

**Status:** proposed · **Date:** 2026-11-22

## Context

[ADR 0007](0007-image-publishing.md) publishes the database image to GHCR
for `linux/amd64` and `linux/arm64` and cleans up old `sha-` images. It
left the backend and frontend images for later: CI builds both as a check
but never pushes them, so a deployment (NFR-1) has nothing to pull.

Unlike the database image, both have build steps: the server compiles
Rust, the frontend runs `npm ci` and Vite. Building arm64 under QEMU
emulation would take far longer than amd64, especially for Rust.

Options:

- **Cross-compile on one amd64 runner:** build stages run on the build
  platform; only the server needs a cross toolchain.
- **A native arm64 runner per platform**, merging the images afterwards:
  needs a push by digest and a merge job per image, and leaves
  intermediate per-platform images as untagged versions that the cleanup
  deliberately does not touch.

## Decision

- **Same publishing as the database image:**
  `ghcr.io/<owner>/track-record-server` and `-frontend`, with the triggers,
  tags, platforms, permissions and cleanup of ADR 0007. Each image
  publishes after its own checks, so a failure in one part does not hold
  back the others.
- **One reusable workflow for all three images**
  (`.github/workflows/publish-image.yml`: push, then cleanup).
- **No emulation: build stages run on the build platform**
  (`FROM --platform=$BUILDPLATFORM`). The server cross-compiles with
  `cargo build --target`; its only C code is `ring` (rustls). The
  frontend's build output is the same for every platform, so it is built
  once. Runtime stages only copy files.

## Consequences

- The cleanup works unchanged: each image is one tagged index with its
  platform and attestation children.
- The checks build only the runner's platform; the cross-compiled arm64
  server is first built when publishing. Locally,
  `docker buildx build --platform linux/amd64,linux/arm64` builds both.
- A new server dependency that compiles C needs its cross toolchain in
  `backend/Dockerfile`, or the arm64 publish fails.
- The server's publish compiles everything twice without a cache, which
  takes several minutes; add a build cache if that becomes a problem.
- Each new package starts private on GHCR (see ADR 0007).
