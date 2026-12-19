# -----------------------------------------------------------------------------
# BreachRadar Backend - Production Multi-Stage Dockerfile (Cloud Run Ready)
# Build from monorepo root: docker build -f backend/Dockerfile .
# -----------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS builder

WORKDIR /app

# Copy workspace manifests first for deterministic dependency caching
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY workers/package.json ./workers/

RUN npm ci --ignore-scripts

# Copy shared & backend source and compile TypeScript
COPY shared ./shared
COPY backend ./backend

RUN npm run build --workspace=shared && npm run build --workspace=backend

# -----------------------------------------------------------------------------
# Production Runtime Image
# -----------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY workers/package.json ./workers/

# Install production-only dependencies + rebuild native bcrypt binary if needed
RUN npm ci --omit=dev --workspace=shared --workspace=backend --include-workspace-root=false

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/backend/dist ./backend/dist

RUN mkdir -p /app/backend/uploads && chown -R node:node /app
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const p=process.env.PORT||8080; fetch('http://127.0.0.1:'+p+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "backend/dist/server.js"]
