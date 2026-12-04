ARG NODE_VERSION=22

# Production dependencies only. adapter-node leaves `dependencies` external, so the
# runtime needs them (including the @cooklang/cooklang WASM parser). None has install scripts.
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:${NODE_VERSION}-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:${NODE_VERSION}-bookworm-slim AS runtime

# git clones, commits and pushes the recipe repo; openssh-client serves SSH remotes;
# tini forwards SIGTERM (so pending commits get pushed) and reaps git/ssh children.
# hadolint ignore=DL3008
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates git openssh-client tini \
	&& rm -rf /var/lib/apt/lists/*

# HOME must be writable for ssh's known_hosts when GIT_KNOWN_HOSTS_FILE is unset.
RUN groupadd --system --gid 10001 sous \
	&& useradd --system --no-log-init --uid 10001 --gid sous --home-dir /home/sous --create-home --shell /usr/sbin/nologin sous \
	&& install -d -o sous -g sous -m 0750 /data

# The repo lives in a subdirectory the app creates itself: git refuses a work tree it
# does not own, and a volume's root is usually owned by root (and may hold lost+found).
# BODY_SIZE_LIMIT: adapter-node's default is 512K; a photo import sends up to 8 x 15 MB.
# Set at deploy time: ORIGIN=https://<public host> (or PROTOCOL_HEADER + HOST_HEADER), else
# SvelteKit answers form POSTs (photo import) with 403; plus the AUTH_*, GIT_* and LLM_* vars.
ENV NODE_ENV=production \
	HOST=0.0.0.0 \
	PORT=3000 \
	BODY_SIZE_LIMIT=128M \
	RECIPES_DIR=/data/recipes \
	HOME=/home/sous

WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json ./

USER 10001:10001
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
	CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "build"]
