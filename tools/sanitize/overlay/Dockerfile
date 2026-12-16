# syntax=docker/dockerfile:1
# Coder-Harness Web image: `cdh web` behind token authentication on port 3080.
#
# Build from the repository root. The client build records the source commit, which it reads
# from `git rev-parse HEAD` unless DSH_CLIENT_COMMIT_HASH is set; the build context excludes
# .git, so the commit is a required build argument:
#   docker build --build-arg DSH_CLIENT_COMMIT_HASH="$(git rev-parse HEAD)" -t coder-harness .

FROM node:24-bookworm-slim AS build
# cc builds the flock addon and node-pty; musl-gcc builds the static Landlock launcher.
RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential ca-certificates git musl-tools python3 \
  && rm -rf /var/lib/apt/lists/*
# CI=true skips the git-hook installer in the root postinstall.
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0 COREPACK_HOME=/opt/corepack
RUN corepack enable && corepack prepare pnpm@11.28.5 --activate
WORKDIR /app
ARG DSH_CLIENT_COMMIT_HASH
RUN test -n "$DSH_CLIENT_COMMIT_HASH" \
  || { echo 'build argument DSH_CLIENT_COMMIT_HASH is required (a git commit hash of the built tree)' >&2; exit 1; }
ENV DSH_CLIENT_COMMIT_HASH=$DSH_CLIENT_COMMIT_HASH
COPY . .
RUN --mount=type=cache,id=coder-harness-pnpm-store,target=/pnpm-store \
  pnpm install --frozen-lockfile --store-dir /pnpm-store
# The root build compiles only the host flock addon; the Linux sandbox also needs landlock-run.
RUN pnpm --dir native/system run build:native
RUN pnpm run build:artifacts

FROM node:24-bookworm-slim AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 COREPACK_HOME=/opt/corepack
COPY --from=build /opt/corepack /opt/corepack
RUN corepack enable && chmod -R a+rX /opt/corepack
RUN groupadd --gid 10001 coder \
  && useradd --uid 10001 --gid 10001 --create-home --home-dir /home/coder --shell /bin/bash coder \
  && mkdir -p /home/coder/.dsh /workspace \
  && chown coder:coder /home/coder/.dsh /workspace
COPY --from=build /app /app
RUN ln -s /app/apps/cli/lib/bin.js /usr/local/bin/cdh \
  && chmod 0755 /app/apps/cli/lib/bin.js /app/docker/entrypoint.sh
ENV DSH_HOME=/home/coder/.dsh PORT=3080
USER coder
WORKDIR /workspace
VOLUME ["/home/coder/.dsh", "/workspace"]
EXPOSE 3080
# The listener binds the container interface address, not loopback; the entry point probes the
# same address it binds, and any HTTP response counts as healthy.
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=5s --retries=3 \
  CMD ["/app/docker/entrypoint.sh", "healthcheck"]
ENTRYPOINT ["/app/docker/entrypoint.sh"]
