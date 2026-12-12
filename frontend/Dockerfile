# track-record web UI: the built Vite app served by nginx, which also
# proxies /ui/api to the backend's UI port. Behind the ingress/auth proxy
# the UI and its API share one origin, so the app uses relative URLs.
#
# Build from the repository root, as the help shows the REST API
# documentation from docs/rest/ (ADR 0025); Dockerfile.dockerignore next to
# this file keeps the context to what the build needs:
#   docker build --file frontend/Dockerfile --tag track-record-frontend .
#
# TR_UI_API_UPSTREAM is the backend UI port (default http://server:8081).
#
# Multi-platform (linux/amd64 and linux/arm64, ADR 0014): the built app is
# the same for every platform, so the build stage runs on the build
# machine's own platform; only the nginx stage differs per target.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY docs/rest/ /src/docs/rest/
COPY frontend/ ./
RUN npm run build

FROM nginxinc/nginx-unprivileged:1-alpine
LABEL org.opencontainers.image.title="track-record-frontend" \
      org.opencontainers.image.description="Track Record web UI" \
      org.opencontainers.image.source="https://github.com/sraesch/track-record"
ENV TR_UI_API_UPSTREAM=http://server:8081
# Only TR_ variables are substituted, so nginx's own $uri etc. stay intact.
ENV NGINX_ENVSUBST_FILTER=^TR_
COPY frontend/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/frontend/dist /usr/share/nginx/html
EXPOSE 8080
