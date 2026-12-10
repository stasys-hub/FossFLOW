# Multi-stage production Dockerfile for FossFLOW (non-root Node 22)
FROM node:22-alpine AS build

WORKDIR /app

# Copy workspace manifests first for deterministic layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/fossflow-core/package.json ./packages/fossflow-core/
COPY packages/fossflow-lib/package.json ./packages/fossflow-lib/
COPY packages/fossflow-app/package.json ./packages/fossflow-app/
COPY packages/fossflow-server/package.json ./packages/fossflow-server/
COPY packages/fossflow-mcp/package.json ./packages/fossflow-mcp/
COPY packages/fossflow-backend/package.json ./packages/fossflow-backend/

RUN npm ci

# Copy monorepo sources and build core, renderer lib, web app, and server
COPY packages ./packages

RUN npm run build --workspace=packages/fossflow-core \
  && npm run build --workspace=packages/fossflow-app \
  && npm run build --workspace=packages/fossflow-mcp \
  && npm run build --workspace=packages/fossflow-server \
  && npm prune --omit=dev

# Runtime image
FROM node:22-alpine AS runtime

WORKDIR /app

ARG INSTALL_ICON_PACKS=""

ENV NODE_ENV=production \
  PORT=3000 \
  HOST=0.0.0.0 \
  DATA_DIR=/data \
  STATIC_DIR=/app/public \
  LOG_LEVEL=info

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/fossflow-core/package.json ./packages/fossflow-core/package.json
COPY --from=build /app/packages/fossflow-core/dist ./packages/fossflow-core/dist
COPY --from=build /app/packages/fossflow-mcp/package.json ./packages/fossflow-mcp/package.json
COPY --from=build /app/packages/fossflow-mcp/dist ./packages/fossflow-mcp/dist
COPY --from=build /app/packages/fossflow-server/package.json ./packages/fossflow-server/package.json
COPY --from=build /app/packages/fossflow-server/dist ./packages/fossflow-server/dist
COPY --from=build /app/packages/fossflow-app/build ./public
COPY scripts/install-icon-packs.mjs ./scripts/install-icon-packs.mjs

RUN mkdir -p /data && \
  if [ -n "$INSTALL_ICON_PACKS" ]; then \
    INSTALL_ICON_PACKS="$INSTALL_ICON_PACKS" node scripts/install-icon-packs.mjs --data-dir /data; \
  fi && \
  chown -R node:node /app /data

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "packages/fossflow-server/dist/main.js"]
