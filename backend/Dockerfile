# syntax=docker/dockerfile:1

FROM node:24-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@11.9.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json ./
COPY core ./core
COPY src ./src

RUN pnpm build

FROM node:24-alpine AS prod-deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.9.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --config.node-linker=hoisted

# Minimal runtime image (Node 24 + qpdf + prod node_modules)
FROM node:24-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache qpdf \
    && mkdir -p /app/logs \
    && chown -R node:node /app

ENV NODE_ENV=production \
    PORT=3300 \
    HOST=0.0.0.0

COPY --from=prod-deps --chown=node:node /app/package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist

USER node
EXPOSE 3300

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3300/api/health || exit 1

CMD ["node", "dist/src/index.js"]
