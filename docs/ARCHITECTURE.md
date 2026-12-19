# BreachRadar System Architecture

## 1. High-Level Topology

```text
                       ┌────────────────────────────────────┐
                       │      Cloud Run: Frontend (Nginx)   │
                       │  React SPA + gzip + security hdrs  │
                       │  Reverse-proxies /api/* -> Backend │
                       └─────────────────┬──────────────────┘
                                         │ HTTPS (/api/v1 & /api/admin)
                                         ▼
┌───────────────────┐  ┌────────────────────────────────────┐  ┌─────────────────────────┐
│ Public API Clients├─▶│      Cloud Run: Backend (API)      ├─▶│  MongoDB Atlas Cluster  │
│ (X-API-Key auth)  │  │ Express + Helmet + Sanitize + Zod  │  │ Users, Catalog, Alerts, │
└───────────────────┘  │ Controllers -> Services -> Models  │  │ Watchlist, AuditLogs    │
                       └─────────────────┬──────────────────┘  └────────────▲────────────┘
                                         │ BullMQ + Cache                   │
                                         ▼                                  │
                       ┌────────────────────────────────────┐               │
                       │     Managed Redis (Memorystore)    │               │
                       │  Queues, Catalog Cache, Outgoing   │               │
                       │  Provider Rate Limiter             │               │
                       └─────────────────▲──────────────────┘               │
                                         │                                  │
                       ┌─────────────────┴──────────────────┐               │
                       │      Workers (BullMQ Consumers)    ├───────────────┘
                       │ Watchlist scans, Reports, Webhooks │
                       │ 24h Catalog Sync (HIBP + XON)      │
                       └────────────────────────────────────┘
```

## 2. Workspaces

- **`shared/`**: Single source of truth for DTOs, queue names (`QUEUE_NAMES`), `maskSensitiveData()`, outgoing rate limiter, and dual-source breach catalog merge & index helpers (`ensureBreachCatalogIndexes`, `mergeBreachSourceRecords`).
- **`backend/`**: Express HTTP API exposing `/api/v1/*`, `/api/admin/*`, `/health` (liveness), and `/readyz` (readiness).
- **`workers/`**: Dedicated BullMQ worker runtime (`concurrency: 1` per queue by default) running watchlist cadence sweeps (5m), daily catalog sync (24h), PDF/CSV report generation, and retried webhook/Slack/email alert deliveries.
- **`frontend/`**: Vite + React 18 SPA bundled into `nginx:1.27-alpine`, serving static assets cleanly while proxying `/api/` to `BACKEND_UPSTREAM` so `HttpOnly` `SameSite=Lax` auth cookies work on the same origin.

## 3. Request Security Pipeline

Every incoming request to `backend` traverses:
1. `app.disable('x-powered-by')` + `trust proxy` (`1` in production for Cloud Run load balancer IP extraction).
2. `helmet(...)`: Strict CSP (`default-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY/SAMEORIGIN`, `Referrer-Policy`, and HSTS (`maxAge=31536000` in production).
3. `cors(...)`: Comma-separated origin whitelist (`CORS_ORIGIN`).
4. Body parsing (`express.json({ limit: '1mb' })`) preserving `req.rawBody` for Stripe webhook HMAC verification.
5. `sanitizeInput`: Deeply strips `$`-prefixed MongoDB operator keys, dotted keys, `__proto__`/`constructor`/`prototype`, and `\0` null bytes across `req.body`, `req.query`, and `req.params`.
6. Rate limiting (`express-rate-limit` per IP + plan-based RPM/daily quota middleware for `X-API-Key` public routes).
7. AuthN/AuthZ (`authenticate` JWT cookie/bearer verification, `authenticateApiKey` SHA-256 lookup, and `requireRole('admin', 'super_admin')` / `requireRole('super_admin')` on `/api/admin`).
8. Structured logging (`logger.ts`): Redacts passwords, JWTs, `br_live_*` / `sk_live_*` keys, DB/Redis credentials, and `?token=` query params automatically.

## 4. Performance & Caching Strategy

- **MongoDB Indexes**: Compound indexes cover all primary query paths (`Alert`, `WatchlistItem`, `BreachCatalog`, `DeliveryLog`, `ApiKey`, `ApiUsageDaily`, `SupportTicket`, `AuditLog`, `Scan`, `Report`, `Integration`, `RefreshToken` TTL, `EmailSearchCache` TTL).
- **Breach Catalog Cache (`backend/src/utils/cache.ts`)**: `BreachCatalogService` caches `getBreaches`, `getBreachByName`, `getBreachStats` (300s TTL), and `getSyncStatus` (60s TTL) in Redis (with bounded in-memory fallback). Cache namespace `breach_catalog:*` is automatically invalidated whenever `syncCatalog()` updates the catalog.
- **Pagination**: All user and admin list queries cap `limit` (`<= 100`) and use indexed `skip`/`limit` + `countDocuments`.
