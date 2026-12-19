# Google Cloud Run Deployment Guide, Checklist & Rollback

## Architecture & Sizing on Google Cloud

| Service | Runtime Target | Port | Min / Max Instances | Probe Configuration |
|---|---|---|---|---|
| **Backend API (`breachradar-backend`)** | Cloud Run Service | `8080` | `--min-instances=1 --max-instances=10` | Startup & Liveness HTTP `GET /health` (`8080`); Readiness check `/readyz` |
| **Frontend Web (`breachradar-frontend`)** | Cloud Run Service (non-root `nginxinc/nginx-unprivileged`) | `8080` | `--min-instances=1 --max-instances=5` | Startup & Liveness HTTP `GET /nginx-health` (`8080`) |
| **Workers (`breachradar-workers`)** | Cloud Run Worker Pool / Compute Engine / Cloud Run `--no-cpu-throttling` | N/A | `--min-instances=1 --max-instances=2` | Background BullMQ loop (requires always-on CPU, not request-scoped) |
| **Database** | MongoDB Atlas (M10+ for prod) | `27017` | Managed | Serverless VPC NAT static IP allowlist or PrivateLink |
| **Redis** | Cloud Memorystore for Redis (or Upstash `rediss://`) | `6379` | Managed (`noeviction`) | Reachable via Serverless VPC Access connector (`REDIS_URL`) |

---

## 1. Secret Manager Entries & Environment Variables

### Required Google Secret Manager Entries
Generate random 32-byte hex keys using `openssl rand -hex 32` and store without trailing newlines:
1. `breachradar-mongodb-uri` -> `MONGODB_URI` (`mongodb+srv://USER:PASS@CLUSTER.mongodb.net/breachradar?retryWrites=true&w=majority`)
2. `breachradar-redis-url` -> `REDIS_URL` (`redis://10.x.x.x:6379` or `rediss://...`)
3. `breachradar-jwt-access` -> `JWT_ACCESS_SECRET` (`>=32` random chars, no `dev_` prefix)
4. `breachradar-jwt-refresh` -> `JWT_REFRESH_SECRET` (distinct `>=32` random chars)
5. `breachradar-encryption-key` -> `ENCRYPTION_KEY` (`64` hex chars / `32` bytes AES-256-GCM key)
6. `breachradar-hmac-key` -> `HMAC_KEY` (`64` hex chars / `32` bytes blind-index key)
7. `breachradar-stripe-secret` -> `STRIPE_SECRET_KEY` (`sk_live_...` or `sk_test_...`)
8. `breachradar-stripe-webhook` -> `STRIPE_WEBHOOK_SECRET` (`whsec_...`)
9. `breachradar-smtp-password` -> `SMTP_PASSWORD` (SMTP relay credential)
10. *(Optional)* `breachradar-hibp-api-key` -> `HIBP_API_KEY`, `breachradar-xon-api-key` -> `XPOSEDORNOT_API_KEY`

### Non-Secret Cloud Run Environment Variables

**Backend (`breachradar-backend`)**:
- `NODE_ENV=production`
- `PORT=8080`
- `API_PREFIX=/api/v1`
- `CLIENT_URL=https://app.yourdomain.com`
- `FRONTEND_URL=https://app.yourdomain.com`
- `CORS_ORIGIN=https://app.yourdomain.com`
- `COOKIE_SAMESITE=lax`
- `BREACH_PROVIDER=xposedornot`
- `BREACH_INTEL_USER_AGENT=BreachRadar-ThreatIntel/1.0 (+https://yourdomain.com; contact=security@yourdomain.com)`
- `THREAT_INTEL_PROVIDER=public`
- `SMTP_HOST=...`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER=...`, `SMTP_FROM=noreply@yourdomain.com`
- `DOMAIN_VERIFICATION_BYPASS=false`
- `INTEGRATION_ALLOW_PRIVATE_TARGETS=false`
- `BILLING_TEST_MODE=false`

**Frontend (`breachradar-frontend`)**:
- `PORT=8080`
- `BACKEND_UPSTREAM=https://breachradar-backend-xxxx.a.run.app`

---

## 2. Initial GCP Setup Commands

```bash
export PROJECT_ID="your-gcp-project-id"
export REGION="us-central1"

gcloud config set project "$PROJECT_ID"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com vpcaccess.googleapis.com

gcloud artifacts repositories create breachradar \
  --repository-format=docker \
  --location="$REGION" \
  --description="BreachRadar production container images"

printf '%s' 'mongodb+srv://USER:PASS@CLUSTER.mongodb.net/breachradar?retryWrites=true&w=majority' | gcloud secrets create breachradar-mongodb-uri --data-file=-
printf '%s' 'redis://10.x.x.x:6379' | gcloud secrets create breachradar-redis-url --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create breachradar-jwt-access --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create breachradar-jwt-refresh --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create breachradar-encryption-key --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create breachradar-hmac-key --data-file=-
printf '%s' 'sk_live_your_stripe_key' | gcloud secrets create breachradar-stripe-secret --data-file=-
printf '%s' 'whsec_your_stripe_webhook' | gcloud secrets create breachradar-stripe-webhook --data-file=-
printf '%s' 'smtp_password_here' | gcloud secrets create breachradar-smtp-password --data-file=-
```

Grant your Cloud Run runtime service account `roles/secretmanager.secretAccessor` on all secrets above.

---

## 3. Staging-Before-Production Flow

1. **CI Gate**: Every PR / push to `main` must pass `.github/workflows/ci.yml` (`verify` + `docker-smoke`, which builds all 3 Dockerfiles and runs `scripts/e2e-smoke.mjs` against `docker compose`).
2. **Staging Deploy (`--no-traffic` Canary / Staging Service)**:
   Deploy candidate image to `breachradar-backend-staging` (or Cloud Run revision with `--no-traffic --tag=canary`), verify `/health`, `/readyz`, Stripe test webhook, and run `scripts/e2e-smoke.mjs` against staging URLs.
3. **Production Deploy with Health Probes**:
   ```bash
   gcloud run deploy breachradar-backend \
     --image="$REGION-docker.pkg.dev/$PROJECT_ID/breachradar/backend:$TAG" \
     --region="$REGION" \
     --port=8080 \
     --min-instances=1 \
     --max-instances=10 \
     --startup-probe="httpGet.path=/health,httpGet.port=8080,initialDelaySeconds=5,periodSeconds=10,failureThreshold=6" \
     --liveness-probe="httpGet.path=/health,httpGet.port=8080,periodSeconds=30,failureThreshold=3" \
     --vpc-connector="breachradar-vpc-connector" \
     --set-secrets="..."

   gcloud run deploy breachradar-frontend \
     --image="$REGION-docker.pkg.dev/$PROJECT_ID/breachradar/frontend:$TAG" \
     --region="$REGION" \
     --port=8080 \
     --min-instances=1 \
     --max-instances=5 \
     --startup-probe="httpGet.path=/nginx-health,httpGet.port=8080,initialDelaySeconds=3,periodSeconds=10,failureThreshold=3" \
     --liveness-probe="httpGet.path=/nginx-health,httpGet.port=8080,periodSeconds=30,failureThreshold=3" \
     --set-env-vars="BACKEND_UPSTREAM=$BACKEND_URL"
   ```

---

## 4. Rollback Command

If post-deploy checks or `/readyz` fail after rollout:

```bash
# 1. List recent Cloud Run revisions to identify the last healthy revision
gcloud run revisions list --service=breachradar-backend --region="$REGION"

# 2. Shift 100% traffic immediately back to the previous healthy revision
gcloud run services update-traffic breachradar-backend \
  --region="$REGION" \
  --to-revisions="breachradar-backend-PREVIOUS_REV=100"

# Roll back frontend if UI assets changed
gcloud run services update-traffic breachradar-frontend \
  --region="$REGION" \
  --to-revisions="breachradar-frontend-PREVIOUS_REV=100"
```

---

## 5. Post-Deploy Verification (Live Smoke Check)

Run the end-to-end smoke script from CI or an operator shell against the live deployed URLs immediately after traffic shifts:

```bash
# Against deployed frontend + proxied /api/v1 (recommended same-origin check):
API_URL=https://app.yourdomain.com WEB_URL=https://app.yourdomain.com node scripts/e2e-smoke.mjs

# Or direct backend + frontend URLs:
API_URL=https://breachradar-backend-xxxx.a.run.app WEB_URL=https://breachradar-frontend-xxxx.a.run.app node scripts/e2e-smoke.mjs
```

Also verify `/readyz` directly (`curl -fsS https://breachradar-backend-xxxx.a.run.app/readyz`) confirms `"mongodb":"ok"` and `"redis":"ok"`, and remove the temporary `e2e_smoke_*` test user created during smoke testing.

---

## 6. Production Go-Live Checklist

- [ ] CI `verify` & `docker-smoke` jobs green on target commit.
- [ ] All 9+ Secret Manager secrets populated with high-entropy production values (no `dev_*` or `0123456789*` defaults).
- [ ] MongoDB Atlas M10+ cluster network access restricted to Cloud Run NAT / PrivateLink; backups enabled.
- [ ] Managed Redis running with `maxmemory-policy=noeviction` and reachable via Serverless VPC connector.
- [ ] Safety env flags verified `false`: `DOMAIN_VERIFICATION_BYPASS=false`, `INTEGRATION_ALLOW_PRIVATE_TARGETS=false`, `BILLING_TEST_MODE=false`.
- [ ] Subscription plans seeded (`node backend/dist/utils/seedPlans.js`) and initial breach catalog synced (`npm run catalog:sync --prefix backend`).
- [ ] Initial `super_admin` bootstrapped via CLI (`npm run admin:bootstrap --workspace=backend`).
- [ ] Stripe production webhook endpoint configured and signing secret stored in `breachradar-stripe-webhook`.
- [ ] Post-deploy `scripts/e2e-smoke.mjs` passed against deployed URLs and `/readyz` returns `200`.
