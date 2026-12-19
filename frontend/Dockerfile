# -----------------------------------------------------------------------------
# BreachRadar Frontend - Production Multi-Stage Dockerfile (Nginx + Cloud Run)
# Build from monorepo root: docker build -f frontend/Dockerfile .
# -----------------------------------------------------------------------------
FROM node:22.14.0-bookworm-slim AS builder

WORKDIR /app

ARG VITE_API_BASE_URL=/api/v1
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY workers/package.json ./workers/

RUN npm ci --ignore-scripts

COPY shared ./shared
COPY frontend ./frontend

RUN npm run build --workspace=shared && npm run build --workspace=frontend

# -----------------------------------------------------------------------------
# Production Nginx Static & Reverse Proxy Server (Non-root UID 101 on port 8080)
# -----------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.27.3-alpine AS runner

ENV PORT=8080
ENV BACKEND_UPSTREAM=http://backend:5000

COPY --chown=101:101 frontend/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --chown=101:101 --from=builder /app/frontend/dist /usr/share/nginx/html

USER 101

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O- http://127.0.0.1:${PORT}/nginx-health >/dev/null 2>&1 || exit 1
