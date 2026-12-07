ARG NODE_BUILD_IMAGE=node:24-bookworm
ARG NODE_RUNTIME_IMAGE=node:24-bookworm-slim

FROM ${NODE_BUILD_IMAGE} AS workspace
WORKDIR /workspace
COPY apps/sync-server/.npmrc /etc/better-eh/npmrc
ENV NPM_CONFIG_USERCONFIG=/etc/better-eh/npmrc
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/sync-server/package.json ./apps/sync-server/
COPY packages/core/package.json ./packages/core/
COPY packages/site-eh/package.json ./packages/site-eh/
COPY packages/site-nh/package.json ./packages/site-nh/
RUN npm install --global pnpm@12.21.0

FROM workspace AS build
RUN pnpm --filter @better-eh/sync-server... install --frozen-lockfile --allow-build=better-sqlite3
COPY apps/sync-server ./apps/sync-server
COPY packages/core ./packages/core
COPY packages/site-eh/src/cache.ts ./packages/site-eh/src/
COPY packages/site-nh/src/cache.ts ./packages/site-nh/src/
RUN pnpm --filter @better-eh/sync-server build

FROM workspace AS dependencies
RUN pnpm --filter @better-eh/sync-server... install --prod --frozen-lockfile --allow-build=better-sqlite3

FROM ${NODE_RUNTIME_IMAGE}
ENV NODE_ENV=production \
    BETTER_EH_SYNC_HOST=0.0.0.0 \
    BETTER_EH_SYNC_DB=/data/sync.sqlite
WORKDIR /workspace/apps/sync-server
RUN mkdir -p /data && chown node:node /data
COPY --from=dependencies /workspace /workspace
COPY --from=build /workspace/apps/sync-server/dist ./dist
COPY --from=build /workspace/apps/sync-server/schema.sql ./
COPY --from=build /workspace/packages/core/src /workspace/packages/core/src
COPY --from=build /workspace/packages/site-eh/src /workspace/packages/site-eh/src
COPY --from=build /workspace/packages/site-nh/src /workspace/packages/site-nh/src
USER node
EXPOSE 8787
CMD ["node", "dist/src/main.js"]
