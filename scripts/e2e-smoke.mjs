/**
 * End-to-End Smoke Verification Script for BreachRadar.
 * Tests critical live flows against running backend + frontend (local dev or Docker Compose):
 *   1. Liveness (/health) & Readiness (/readyz)
 *   2. Plans endpoint (DB-backed)
 *   3. Register + Login + Authenticated profile (/auth/me)
 *   4. Breach Catalog search & stats
 *   5. Password k-Anonymity range check
 *   6. API Key creation, public API call, and revocation cleanup
 *   7. Frontend root HTML delivery
 *
 * Usage:
 *   API_URL=http://localhost:5000 WEB_URL=http://localhost:5173 node scripts/e2e-smoke.mjs
 */

const API_URL = (process.env.API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const WEB_URL = (process.env.WEB_URL || 'http://localhost:5173').replace(/\/+$/, '');

function assert(condition, msg) {
  if (!condition) {
    throw new Error(`SMOKE ASSERTION FAILED: ${msg}`);
  }
}

async function reqJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // plain text / html
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function main() {
  console.log(`Running E2E Smoke Tests against API=${API_URL}, WEB=${WEB_URL}`);

  // 1. Liveness & Readiness
  const health = await reqJson(`${API_URL}/health`);
  assert(health.status === 200 && health.json?.status === 'ok', `GET /health returned ${health.status}`);
  assert(health.headers.get('x-content-type-options') === 'nosniff', 'Helmet x-content-type-options missing');
  console.log('[PASS] /health + Helmet headers');

  const ready = await reqJson(`${API_URL}/readyz`);
  assert(ready.status === 200 && ready.json?.status === 'ready', `GET /readyz returned ${ready.status}: ${ready.text}`);
  console.log('[PASS] /readyz (MongoDB & Redis connected)');

  // 2. Plans endpoint
  const plans = await reqJson(`${API_URL}/api/v1/plans`);
  assert(
    plans.status === 200 && Array.isArray(plans.json?.data) && plans.json.data.length > 0,
    `GET /api/v1/plans failed: ${plans.status} ${plans.text}`
  );
  console.log(`[PASS] /api/v1/plans (${plans.json.data.length} plans)`);

  // 3. Register + Login + /auth/me
  const uniqueEmail = `e2e_smoke_${Date.now()}@example.com`;
  const password = 'SmokeTest#Password2026!';
  const reg = await reqJson(`${API_URL}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'E2E Smoke User',
      email: uniqueEmail,
      password,
      signupPersona: 'security_professional',
    }),
  });
  assert(reg.status === 201 && reg.json?.data?.user?.email === uniqueEmail, `Register failed: ${reg.status} ${reg.text}`);
  console.log('[PASS] /api/v1/auth/register');

  const login = await reqJson(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: uniqueEmail, password }),
  });
  assert(login.status === 200 && login.json?.data?.accessToken, `Login failed: ${login.status} ${login.text}`);
  const accessToken = login.json.data.accessToken;
  console.log('[PASS] /api/v1/auth/login');

  const me = await reqJson(`${API_URL}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert(me.status === 200 && me.json?.data?.user?.email === uniqueEmail, `GET /auth/me failed: ${me.status}`);
  console.log('[PASS] /api/v1/auth/me');

  // 4. Breach catalog + stats
  const breaches = await reqJson(`${API_URL}/api/v1/breaches?limit=5`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert(breaches.status === 200 && Array.isArray(breaches.json?.data?.breaches), `GET /breaches failed: ${breaches.status}`);

  const stats = await reqJson(`${API_URL}/api/v1/breaches/stats`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert(stats.status === 200 && typeof stats.json?.data?.totalBreaches === 'number', `GET /breaches/stats failed: ${stats.status}`);
  console.log(`[PASS] /api/v1/breaches & /stats (total=${stats.json.data.totalBreaches})`);

  // 5. k-Anonymity Password Range Check
  const pw = await reqJson(`${API_URL}/api/v1/tools/password-range`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ prefix: '5BAA6' }),
  });
  assert(pw.status === 200 && typeof pw.json?.data?.prefix === 'string', `Password range failed: ${pw.status}`);
  console.log('[PASS] /api/v1/tools/password-range');

  // 6. API Key -> Public API -> Revoke -> 401
  const createdKey = await reqJson(`${API_URL}/api/v1/api-keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ name: 'Smoke Key', scopes: ['breaches:read'] }),
  });
  assert(
    createdKey.status === 201 && createdKey.json?.data?.plainTextKey,
    `Create API key failed: ${createdKey.status} ${createdKey.text}`
  );
  const apiKeySecret = createdKey.json.data.plainTextKey;
  const apiKeyId = createdKey.json.data.apiKey.id;

  const pubUsage = await reqJson(`${API_URL}/api/v1/public/usage`, {
    headers: { 'X-API-Key': apiKeySecret },
  });
  assert(pubUsage.status === 200, `GET /api/v1/public/usage failed: ${pubUsage.status}`);

  const revokeRes = await reqJson(`${API_URL}/api/v1/api-keys/${apiKeyId}/revoke`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  assert(revokeRes.status === 200, `Revoke API key failed: ${revokeRes.status}`);

  const revokedPub = await reqJson(`${API_URL}/api/v1/public/usage`, {
    headers: { 'X-API-Key': apiKeySecret },
  });
  assert(revokedPub.status === 401, `Revoked API key should return 401, got ${revokedPub.status}`);
  console.log('[PASS] API key creation -> public call -> revocation -> 401');

  // 7. NoSQL injection attempt rejected cleanly
  const inj = await reqJson(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: { $ne: null }, password: { $gt: '' } }),
  });
  assert(inj.status === 400 || inj.status === 401, `Injection probe returned unexpected ${inj.status}`);
  console.log('[PASS] NoSQL operator injection rejected');

  // 8. Frontend shell check
  const web = await fetch(`${WEB_URL}/`);
  const html = await web.text();
  assert(web.status === 200 && /<div id="root"/i.test(html), `Frontend root check failed: ${web.status}`);
  console.log('[PASS] Frontend SPA shell served');

  console.log('\nALL E2E SMOKE CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
