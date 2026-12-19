# BreachRadar Operations Runbook

## 1. Service Health & Readiness Checks

| Check | Endpoint / Command | Expected Output |
|---|---|---|
| API Liveness | `GET /health` | `200 OK` `{ "status": "ok" }` |
| API Readiness | `GET /readyz` (or `/api/v1/health/ready`) | `200 OK` `{ "status": "ready", "checks": { "mongodb": "ok", "redis": "ok" } }` |
| Admin System Health UI | `/admin/system-health` | MongoDB ping ms, Redis state, 3 BullMQ queue counts, SMTP & provider status |
| Manual DB Connection Test | `npm run verify --workspace=backend` | Exits `0` after MongoDB Atlas DNS/SRV & auth check |

If `/readyz` returns `503 Service Unavailable`:
1. Inspect `checks.mongodb` and `checks.redis` in the JSON response.
2. Verify Atlas Network Access allowlist / VPC connector or Redis Memorystore health.

---

## 2. Breach Catalog Sync Recovery

- **Automatic schedule**: Runs every 24h in `workers` (`catalog-sync-24h-repeatable`) and on backend startup if catalog is empty or stale (>24h).
- **Inspect sync health**: Check `GET /api/v1/breaches/sync-status` or `/admin/system-health`.
- **HIBP shows `"not configured"`**: Ensure `BREACH_INTEL_USER_AGENT` is non-empty in environment config, then restart backend/workers.
- **Manual resync**:
  ```bash
  npm run catalog:sync --prefix backend
  ```
- **Audit / repair historical catalog fields**:
  ```bash
  # Dry run first:
  npm run catalog:audit --prefix backend
  # Re-sync and clean corrupted/invented records:
  npm run catalog:audit --prefix backend -- --fix
  ```

---

## 3. BullMQ Queue & Dead-Letter Triage

Workers process 10 queues at `concurrency: 1`.
- **Inspect failed jobs**: View `/admin/system-health` -> Queues (`monitoring`, `integration`, `reports`), or search worker logs for `[DEAD-LETTER]`.
- **Integration delivery failures**:
  - Check `DeliveryLog` entries in user `/integrations` history or `/admin/integrations`.
  - Integration SSRF rules reject redirects or private/loopback targets in production (`INTEGRATION_ALLOW_PRIVATE_TARGETS=false`).
  - Failed deliveries retry up to 3 attempts with backoff; after 5 consecutive failures an integration transitions to `failing` until fixed and re-tested.

---

## 4. Incident Response & Emergency Actions

### Suspicious Activity / Compromised User or API Key
1. **Revoke User Sessions**: User resets password (automatically revokes all `RefreshToken` rows) or admin suspends the user (`PATCH /api/admin/users/:id` -> `{ "status": "suspended" }`). Suspended users are rejected on JWT/API-key/refresh calls immediately.
2. **Revoke API Key**: `POST /api/admin/api-keys/:id/revoke` (recorded in `AuditLog`). Revoked keys immediately fail with `401`.
3. **Inspect Audit Trail**: Filter `/admin/audit-logs` by actor email, action, or resource ID.

### Secret Rotation Checklist
- **JWT Secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`)**: Rotate in Secret Manager and redeploy `breachradar-backend`. Active users simply re-authenticate cleanly.
- **Redis Credentials (`REDIS_URL`)**: Rotate password at Redis provider, update `breachradar-redis-url` in Secret Manager, and restart both `backend` and `workers`.
- **Encryption Keys (`ENCRYPTION_KEY`, `HMAC_KEY`)**: Do **not** rotate `ENCRYPTION_KEY` in-place without re-encrypting `Integration` configs and `WatchlistItem` encrypted values (`HMAC_KEY` blind hashes also require re-hashing existing `WatchlistItem.valueHash` entries).

### Maintenance Mode
Toggle `systemPreferences.enableMaintenanceMode` via `/admin/settings` (`PATCH /api/admin/settings` with `super_admin`), tracked automatically in `AuditLog`.

---

## 5. Accepted Dependency Risk Register (`npm audit --omit=dev`)

`npm audit fix` and replacing native `bcrypt` with pure-JS `bcryptjs` resolved all non-breaking and native-toolchain advisories (`tar`, `@mapbox/node-pre-gyp`, `glob`, `rimraf`, `body-parser`, `follow-redirects`, `qs`). The following **5 semver-major runtime advisories** remain recorded as accepted risk until the scheduled major upgrade window:

| Package | Severity | Path | Advisories & Mitigation | Next Review Date |
|---|---|---|---|---|
| `mongodb` / `mongoose` (`8.3.1`) | Critical | Runtime (`backend`, `workers`) | GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj. Mitigated: `database.ts` validates trusted `MONGODB_URI` from Secret Manager (never user-supplied); OIDC auth is unused (SCRAM-SHA-256 over TLS). Upgrade path: `mongoose@9.x`. | 2027-01-15 |
| `zod` (`3.23.4`) | High | Runtime (`backend` validators) | GHSA-mrhx-c7xc-m3w5 (memory exhaustion on oversized collections). Mitigated: `express.json({ limit: '1mb' })` caps total request bodies and schemas constrain string/array bounds. Upgrade path: `zod@4.x`. | 2027-01-15 |
| `react-router` / `react-router-dom` (`6.22.3`) | High / Moderate | Runtime (`frontend` SPA) | GHSA-wrjc-x8rr-h8h6, GHSA-337j-9hxr-rhxg, GHSA-7m2v-44vx-v55w, GHSA-x8j4-g9rr-8j87. Mitigated: BreachRadar frontend is a static client-side SPA with no SSR hydration or `redirect()` loaders; route targets are internal paths. Upgrade path: `react-router-dom@7.x`. | 2027-01-15 |

