# BreachRadar Environment & Secrets Reference

## 1. Backend & Workers Core Variables

| Variable | Required | Default (Dev) | Production Requirement & Notes |
|---|---|---|---|
| `NODE_ENV` | Yes | `development` | Must be `production` in Cloud Run; fails closed for dev bypasses/test billing. |
| `PORT` | Yes | `5000` (`8080` in container) | HTTP listen port (`process.env.PORT` injected by Cloud Run). |
| `API_PREFIX` | No | `/api/v1` | Mounted API base path. |
| `MONGODB_URI` | Yes | `mongodb://localhost:27017/breachradar` | MongoDB Atlas SRV connection string (`mongodb+srv://...`) stored in Secret Manager. |
| `REDIS_URL` | Yes | `redis://localhost:6379` | Managed Redis URL (`redis://` or `rediss://`) stored in Secret Manager. |
| `JWT_ACCESS_SECRET` | Yes | `dev_jwt_access_...` | Secret Manager. Must be >=32 chars and not `dev_*` in production. |
| `JWT_REFRESH_SECRET` | Yes | `dev_jwt_refresh_...` | Secret Manager. Must differ from `JWT_ACCESS_SECRET` and >=32 chars in production. |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Short-lived access token TTL. |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Rotating refresh token TTL. |
| `ENCRYPTION_KEY` | Yes (prod) | *(derived/example)* | 32-byte hex/string AES-256-GCM key for integration/watchlist encryption. Secret Manager; `0123456789*` example rejected in production. |
| `HMAC_KEY` | Yes (prod) | *(derived/example)* | 32-byte hex/string key for watchlist blind indexing. Secret Manager; `0123456789*` example rejected in production. |
| `CLIENT_URL` / `FRONTEND_URL` | Yes (prod) | `http://localhost:5173` | Public HTTPS origin of the frontend app (used in reset/verification links). |
| `CORS_ORIGIN` | Yes (prod) | `http://localhost:5173` | Comma-separated allowed origins (e.g., `https://app.breachradar.io,https://admin.breachradar.io`). |
| `COOKIE_SAMESITE` | No | `lax` | Keep `lax` when frontend Nginx proxies `/api/`; set `none` only for cross-site HTTPS subdomains. |
| `COOKIE_DOMAIN` | No | *(unset)* | Optional parent domain cookie scope. |

## 2. Threat Intelligence & Providers

| Variable | Required | Default | Notes |
|---|---|---|---|
| `BREACH_PROVIDER` | Yes | `xposedornot` | `"xposedornot"` \| `"none"` (\`"local"\` blocked in production). |
| `BREACH_INTEL_USER_AGENT` | Recommended | *(empty)* | Required to enable HIBP catalog sync (e.g., `BreachRadar-ThreatIntel/1.0 (+https://breachradar.io; contact=security@breachradar.io)`). If empty, HIBP marks `"not configured"` cleanly. |
| `THREAT_INTEL_PROVIDER` | No | `public` | `"public"` \| `"hibp_pastes"` \| `"none"`. |
| `HIBP_API_KEY` | No | *(empty)* | Optional HIBP paid key (email/paste lookups if `hibp_pastes` enabled). Secret Manager. |
| `XPOSEDORNOT_API_KEY` | No | *(empty)* | Optional domain API key for verified domain enterprise checks. Secret Manager. |

## 3. Email (SMTP) & Billing (Stripe)

| Variable | Required | Default | Notes |
|---|---|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Yes (prod email) | `""`, `587`, `false` | SMTP relay host & TLS settings for email verification, password reset, and alert emails. |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Yes (prod email) | `""` | SMTP credentials stored in Secret Manager. |
| `STRIPE_SECRET_KEY` | Yes (prod billing) | `""` | `sk_live_...` or `sk_test_...` stored in Secret Manager. |
| `STRIPE_WEBHOOK_SECRET` | Yes (prod billing) | *(dev test secret)* | `whsec_...` webhook signing secret stored in Secret Manager. |
| `BILLING_TEST_MODE` | No | `false` in prod | Must stay `false` in production; controller fails closed when `NODE_ENV=production`. |

## 4. Safety Guards (Must Be False / Unset in Production)

| Variable | Production Rule |
|---|---|
| `DOMAIN_VERIFICATION_BYPASS` | Must be `false` (startup fails if `true` when `NODE_ENV=production`). |
| `INTEGRATION_ALLOW_PRIVATE_TARGETS` | Must be `false` (startup fails if `true` when `NODE_ENV=production`; preserves SSRF blocks). |

## 5. Frontend Container Variables

| Variable | Stage | Default | Notes |
|---|---|---|---|
| `VITE_API_BASE_URL` | Build ARG | `/api/v1` | Baked into Vite bundle; keep `/api/v1` when using Nginx proxy. |
| `PORT` | Runtime ENV | `8080` | Nginx listen port inside container (`PORT` provided by Cloud Run). |
| `BACKEND_UPSTREAM` | Runtime ENV | `http://backend:5000` | Target Cloud Run Backend URL (e.g., `https://breachradar-backend-xxx.run.app`). |
