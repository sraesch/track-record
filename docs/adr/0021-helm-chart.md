# ADR 0021: Helm chart

**Status:** proposed · **Date:** 2026-11-23

## Context

The requirements ask for a Kubernetes deployment with a Helm chart (NFR-1):
a stateless backend that scales horizontally and a shared `ReadWriteMany`
volume for attachments ([ADR 0003](0003-attachment-storage.md)). All three
images are on GHCR ([ADR 0007](0007-image-publishing.md),
[ADR 0014](0014-server-and-frontend-images.md)); migrations run with
`track-record-migrate` from the database image
([ADR 0006](0006-database-image.md)). `deploy/local/` builds its own images
and is not meant for production.

The access model matters most (NFR-2). The server's machine port (`/api`,
`/mcp`) checks API tokens; its UI port (`/ui/api`) has no authentication
and is the only place for invalidation, deletion and token management
([ADR 0008](0008-backend-service.md)). Nothing outside the cluster may
reach the UI port except through the frontend and its auth proxy.

For publishing, a classic chart repository (`index.yaml` on GitHub Pages
with chart-releaser) needs an extra branch or Pages site; OCI uses the
registry the images are already in.

## Decision

- **The chart lives in `deploy/helm/track-record/`**, with `test.sh`,
  `install-test.sh` and `publish.sh` beside it.
- **The chart version is the system version** ([ADR 0020](0020-release-process.md)):
  `version` and `appVersion` change in the release commit, so one number
  tells which images a chart deploys and there are no chart-only releases.
- **One `imageTag` (default `appVersion`) sets all three images**, which
  are built from one commit; each can be overridden.
- **Published as OCI to GHCR** (`oci://ghcr.io/<owner>/charts/track-record`)
  for `v*` tags only, after the chart checks and the three image publishes
  of the same run, so a chart never points at missing images. No chart for
  `develop` or `main`: moving tags don't fit SemVer chart versions.
- **Two Services for the server:** the machine Service carries only the
  machine port and is what ingresses and routes point at; the UI Service
  carries only the UI port, is always `ClusterIP` and is used only by the
  frontend. A misconfigured ingress cannot reach the UI port, because no
  Service it may use has it.
- **Two ingresses (or Gateway API `HTTPRoute`s):** the machine one routes
  `/api` and `/mcp` and bypasses the auth proxy; the UI one routes to the
  frontend and carries the auth proxy.
- **NetworkPolicies on by default:** the UI port accepts only the frontend
  pods (plus configured extras), the in-cluster database only the server
  and the migration job. Without an enforcing network plugin, the Service
  split still holds.
- **Migrations as a hook Job:** `pre-upgrade` always, so new server pods
  never find missing migrations and a failing migration stops the upgrade
  before anything changes; `pre-install` only with an external database,
  since the in-cluster one migrates on first start. The server never
  migrates.
- **Optional in-cluster database** (a single PostgreSQL StatefulSet), or an
  external one.
- **Connection settings as `PG*` variables** for both server and migration
  job, so the password comes straight from a Secret and never needs URL
  escaping.
- **Data outlives the release** (FR-8): the attachment PVC and a generated
  database password are `helm.sh/resource-policy: keep`, and the database
  volume is retained.
- **Hardened pods:** non-root, read-only root filesystems, no service
  account tokens, dropped capabilities.
- **Checks:** `test.sh` (lint, template, kubeconform, the access rules on
  every rendering, the version check) and `install-test.sh` (install,
  `helm test`, upload and read back, upgrade, external database), both in
  CI.

## Consequences

- The first chart push creates a private GHCR package.
- Before the first release the default images do not exist; installs from
  `develop` set `imageTag`.
- Reinstalling over a kept database volume with a newer chart does not
  migrate; a second `helm upgrade` does.
- The in-cluster database has no replication or backups; production
  setups with terabytes of results (NFR-3) are expected to use an external
  database.
- The wait-for-database init container pulls the ~700 MB database image
  onto every server node (it can be turned off).
- Renderers without cluster access (`helm template`, GitOps) cannot look up
  a generated password and must set one.
- `ReadWriteOnce` attachment volumes work only while all server pods share
  a node.
- The install check depends on the published `develop` images, so it
  checks the chart, not the images of the commit under test.

## Left for later ADRs

Backups (database and attachment volume), signing the chart and images, a
PodDisruptionBudget, and a `ServiceMonitor` once there are metrics.
