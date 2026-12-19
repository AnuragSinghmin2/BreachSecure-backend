# -----------------------------------------------------------------------------
# BreachRadar Background Workers - Production Multi-Stage Dockerfile
# Build from monorepo root: docker build -f workers/Dockerfile .
# -----------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY workers/package.json ./workers/

RUN npm ci --ignore-scripts

COPY shared ./shared
COPY workers ./workers

RUN npm run build --workspace=shared && npm run build --workspace=workers

# -----------------------------------------------------------------------------
# Production Runtime Image
# -----------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY workers/package.json ./workers/

RUN npm ci --omit=dev --workspace=shared --workspace=workers --include-workspace-root=false

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/workers/dist ./workers/dist

RUN mkdir -p /app/workers/storage && chown -R node:node /app
USER node

CMD ["node", "workers/dist/index.js"]
