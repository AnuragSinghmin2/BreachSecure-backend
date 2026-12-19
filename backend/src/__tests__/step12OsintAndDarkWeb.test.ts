import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { maskSensitiveData } from '../utils/masking';
import { setDarkWebProvider } from '../providers/DarkWebProvider';
import { PublicOsintThreatProvider } from '../providers/PublicOsintThreatProvider';
import { IntelFinding } from '../models/IntelFinding';
import { Alert } from '../models/Alert';
import { WatchlistItem } from '../models/WatchlistItem';
import { BreachCatalog } from '../models/BreachCatalog';
import { dashboardService } from '../services/dashboard.service';
import { env } from '../config/env';

describe('Step 12: Dark Web, Paste Monitoring, OSINT & Credential Masking', () => {
  const app = createApp();
  const userA = new Types.ObjectId();
  const userB = new Types.ObjectId();
  const sampleCatalogId = new Types.ObjectId();

  const tokenA = generateAccessToken({ userId: userA.toString(), email: 'alice@acme.io', role: 'user' });
  const tokenB = generateAccessToken({ userId: userB.toString(), email: 'bob@other.io', role: 'user' });

  let findingsStore: any[] = [];
  let alertsStore: any[] = [];
  let watchlistStore: any[] = [];

  beforeEach(() => {
    jest.restoreAllMocks();
    findingsStore = [];
    alertsStore = [];
    watchlistStore = [
      {
        _id: new Types.ObjectId(),
        owner: userA,
        type: 'keyword',
        value: 'acme',
        status: 'active',
        riskLevel: 'No Risk',
        scanState: 'never_scanned',
        lastCheckedAt: null,
        lastResultCount: 0,
        save: jest.fn().mockImplementation(async function (this: any) {
          return this;
        }),
      },
    ];

    setDarkWebProvider(new PublicOsintThreatProvider());

    jest.spyOn(dashboardService, 'clearCache').mockResolvedValue();

    jest.spyOn(WatchlistItem, 'find').mockImplementation(((query: any) => ({
      exec: jest.fn().mockImplementation(async () =>
        watchlistStore.filter((w) => w.owner.toString() === query.owner.toString())
      ),
    })) as any);

    jest.spyOn(BreachCatalog, 'find').mockImplementation((() => ({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([
        {
          _id: sampleCatalogId,
          name: 'AcmeCorp2024',
          title: 'Acme Corp Leak',
          domain: 'acme.io',
          breachedDate: new Date('2024-06-01'),
          recordsCount: 15000,
          severity: 'High',
          dataClasses: ['Email addresses', 'Passwords'],
          description: 'Leaked combo alice@acme.io:SuperSecretPass99 and api_key=sk_live_ABCDEF1234567890',
        },
      ]),
    })) as any);

    jest.spyOn(IntelFinding, 'findOne').mockImplementation(((query: any) => {
      const hit = findingsStore.find((f) => {
        if (query._id && f._id.toString() !== query._id.toString()) return false;
        if (query.owner && f.owner.toString() !== query.owner.toString()) return false;
        if (query.findingHash && f.findingHash !== query.findingHash) return false;
        return true;
      });
      return { exec: jest.fn().mockResolvedValue(hit || null) } as any;
    }) as any);

    jest.spyOn(IntelFinding, 'create').mockImplementation((async (data: any) => {
      if (
        findingsStore.some(
          (f) => f.owner.toString() === data.owner.toString() && f.findingHash === data.findingHash
        )
      ) {
        const dup: any = new Error('E11000');
        dup.code = 11000;
        throw dup;
      }
      const masked = maskSensitiveData(data.snippet || '');
      const row = {
        ...data,
        _id: new Types.ObjectId(),
        snippet: masked.maskedText,
        redactedFields: Array.from(new Set([...(data.redactedFields || []), ...masked.redactedTypes])),
        createdAt: new Date(),
        updatedAt: new Date(),
        save: jest.fn().mockImplementation(async function (this: any) {
          return this;
        }),
      };
      findingsStore.push(row);
      return row;
    }) as any);

    jest.spyOn(IntelFinding, 'find').mockImplementation(((query: any) => ({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockImplementation(async () =>
        findingsStore.filter((f) => {
          if (f.owner.toString() !== query.owner.toString()) return false;
          if (query.severity && f.severity !== query.severity) return false;
          if (query.status && f.status !== query.status) return false;
          if (query.category && f.category !== query.category) return false;
          return true;
        })
      ),
    })) as any);

    jest.spyOn(IntelFinding, 'countDocuments').mockImplementation((async (query: any) => {
      return findingsStore.filter((f) => {
        if (f.owner.toString() !== query.owner.toString()) return false;
        if (query.severity && f.severity !== query.severity) return false;
        if (query.status && f.status !== query.status) return false;
        if (query.category && f.category !== query.category) return false;
        return true;
      }).length;
    }) as any);

    jest.spyOn(IntelFinding, 'aggregate').mockResolvedValue([{ _id: 'new', count: 1 }] as any);

    jest.spyOn(IntelFinding, 'findOneAndUpdate').mockImplementation(((query: any, update: any) => {
      const idx = findingsStore.findIndex(
        (f) => f._id.toString() === query._id.toString() && f.owner.toString() === query.owner.toString()
      );
      let updated: any = null;
      if (idx !== -1) {
        findingsStore[idx] = { ...findingsStore[idx], ...(update.$set || {}), updatedAt: new Date() };
        updated = findingsStore[idx];
      }
      return { exec: jest.fn().mockResolvedValue(updated) } as any;
    }) as any);

    jest.spyOn(Alert, 'create').mockImplementation((async (data: any) => {
      if (
        alertsStore.some(
          (a) =>
            a.owner.toString() === data.owner.toString() &&
            a.watchlistItem.toString() === data.watchlistItem.toString() &&
            a.breachName === data.breachName
        )
      ) {
        const dup: any = new Error('E11000');
        dup.code = 11000;
        throw dup;
      }
      const alertRow = { ...data, _id: new Types.ObjectId(), createdAt: new Date(), updatedAt: new Date() };
      alertsStore.push(alertRow);
      return alertRow as any;
    }) as any);

    jest.spyOn(Alert, 'findOne').mockImplementation(((query: any) => {
      const hit = alertsStore.find(
        (a) =>
          (!query.owner || a.owner.toString() === query.owner.toString()) &&
          (!query.watchlistItem || a.watchlistItem.toString() === query.watchlistItem.toString()) &&
          (!query.breachName || a.breachName === query.breachName)
      );
      return {
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue(hit || null),
        }),
        lean: jest.fn().mockResolvedValue(hit || null),
      } as any;
    }) as any);

    jest.spyOn(Alert, 'updateOne').mockImplementation((async (query: any, update: any) => {
      const idx = alertsStore.findIndex(
        (a) => a._id.toString() === query._id.toString() && a.owner.toString() === query.owner.toString()
      );
      if (idx !== -1) {
        alertsStore[idx] = { ...alertsStore[idx], ...(update.$set || {}) };
      }
      return { modifiedCount: idx !== -1 ? 1 : 0 } as any;
    }) as any);

    // Mock global fetch for psbdmp / crt.sh / rdap.org
    jest.spyOn(global, 'fetch').mockImplementation((async (input: any) => {
      const url = String(input);
      if (url.includes('psbdmp.ws')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'PasteXYZ1',
                time: '2026-01-10T10:00:00Z',
                text: 'acme dump: john.doe@acme.io:Hunter2Password! token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.sigvaluehere123',
              },
            ],
          }),
        } as any;
      }
      if (url.includes('crt.sh')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 777,
              common_name: 'login-acme-verify.example.net',
              issuer_name: 'CN=R11, O=Let\'s Encrypt',
              not_before: '2026-01-11T00:00:00Z',
              not_after: '2026-04-11T00:00:00Z',
            },
          ],
        } as any;
      }
      if (url.includes('rdap.org')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ldhName: 'acme.io',
            country: 'US',
            entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar']]] }],
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any);
  });

  afterEach(() => {
    setDarkWebProvider(null);
  });

  it('masks plaintext credentials, combo pairs, API keys, and JWT tokens unconditionally', () => {
    const raw =
      'alice@acme.com:SuperSecret#99 password="TopSecret!" api_key=sk_live_1234567890abcdef bearer eyJhbGciOiJIUzI1NiJ9.eyJhIjoiYiJ9.sigpart123456';
    const res = maskSensitiveData(raw);

    expect(res.maskedText).not.toContain('SuperSecret#99');
    expect(res.maskedText).not.toContain('TopSecret!');
    expect(res.maskedText).not.toContain('sk_live_1234567890abcdef');
    expect(res.maskedText).not.toContain('sigpart123456');
    expect(res.maskedText).toContain('[REDACTED_PASSWORD]');
    expect(res.maskedText).toContain('[REDACTED_SECRET]');
    expect(res.maskedText).toContain('[REDACTED_JWT]');
    expect(res.hadSensitiveData).toBe(true);
  });

  it('scans keyword watchlist items through PublicOsintThreatProvider, masks findings, and creates linked Step 6 Alerts', async () => {
    const scanRes = await request(app)
      .post('/api/v1/exposure-intel/scan')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.scannedTargets).toBe(1);
    expect(scanRes.body.data.findingsCreated).toBe(3); // catalog + psbdmp + crt.sh
    expect(scanRes.body.data.alertsCreated).toBe(3);

    // Ensure NO plaintext credentials were stored or returned anywhere
    const serialized = JSON.stringify(findingsStore);
    expect(serialized).not.toContain('SuperSecretPass99');
    expect(serialized).not.toContain('Hunter2Password!');
    expect(serialized).not.toContain('sk_live_ABCDEF1234567890');
    expect(serialized).not.toContain('sigvaluehere123');
    expect(serialized).not.toContain('john.doe@acme.io');

    // Every finding is linked to a deduplicated Step 6 Alert
    expect(alertsStore).toHaveLength(3);
    for (const f of findingsStore) {
      expect(f.alertId).toBeTruthy();
    }

    // Re-running scan deduplicates findings and alerts cleanly
    const secondRes = await request(app)
      .post('/api/v1/exposure-intel/scan')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.data.findingsCreated).toBe(0);
    expect(secondRes.body.data.alertsCreated).toBe(0);
    expect(findingsStore).toHaveLength(3);
    expect(alertsStore).toHaveLength(3);
  });

  it('filters findings, updates status with Alert sync, and enforces per-user ownership isolation', async () => {
    await request(app)
      .post('/api/v1/exposure-intel/scan')
      .set('Authorization', `Bearer ${tokenA}`);

    const listRes = await request(app)
      .get('/api/v1/exposure-intel/findings?category=paste')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.findings).toHaveLength(1);
    const findingId = listRes.body.data.findings[0].id;

    // Cross-user isolation: User B gets 404 on User A's finding
    const crossRead = await request(app)
      .get(`/api/v1/exposure-intel/findings/${findingId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossRead.status).toBe(404);

    const crossUpdate = await request(app)
      .patch(`/api/v1/exposure-intel/findings/${findingId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'resolved' });
    expect(crossUpdate.status).toBe(404);

    // Owner updates finding to resolved -> syncs linked Alert status
    const okUpdate = await request(app)
      .patch(`/api/v1/exposure-intel/findings/${findingId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'resolved' });
    expect(okUpdate.status).toBe(200);
    expect(okUpdate.body.data.finding.status).toBe('resolved');
    const stored = findingsStore.find((f) => f._id.toString() === findingId);
    const linkedAlert = alertsStore.find((a) => a._id.toString() === stored.alertId.toString());
    expect(linkedAlert.status).toBe('resolved');
  });

  it('performs live OSINT lookup with SSRF private-IP protection', async () => {
    const ssrfRes = await request(app)
      .post('/api/v1/exposure-intel/osint/lookup')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ target: '127.0.0.1', targetType: 'ip' });
    expect(ssrfRes.status).toBe(400);

    const metaRes = await request(app)
      .post('/api/v1/exposure-intel/osint/lookup')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ target: '169.254.169.254', targetType: 'ip' });
    expect(metaRes.status).toBe(400);

    const domainRes = await request(app)
      .post('/api/v1/exposure-intel/osint/lookup')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ target: 'acme.io', targetType: 'domain' });

    expect(domainRes.status).toBe(200);
    expect(domainRes.body.data.targetType).toBe('domain');
    expect(domainRes.body.data.rdap.registrar).toBe('Example Registrar');
    expect(domainRes.body.data.certificates[0].commonName).toBe('login-acme-verify.example.net');
    expect(domainRes.body.data.catalogMatches).toHaveLength(1);
    expect(domainRes.body.data.mentions.length).toBeGreaterThan(0);
    expect(JSON.stringify(domainRes.body.data.mentions)).not.toContain('Hunter2Password!');
  });

  it('supports optional HIBP Pastes API v3 when HIBP_API_KEY is configured and masks returned emails', async () => {
    const prevKey = env.HIBP_API_KEY;
    env.HIBP_API_KEY = 'hibp-test-key';
    jest.spyOn(global, 'fetch').mockImplementation((async (input: any) => {
      if (String(input).includes('haveibeenpwned.com/api/v3/pasteaccount')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              Source: 'Pastebin',
              Id: 'AbC123xy',
              Title: 'Employee List Dump',
              Date: '2026-02-01T00:00:00Z',
              EmailCount: 250,
            },
          ],
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any);

    try {
      const provider = new PublicOsintThreatProvider();
      const candidates = await provider.searchHibpPastes('alice@acme.io', 'al***@ac***.io', 5);
      expect(candidates).toHaveLength(1);
      expect(candidates[0].source).toBe('hibp_pastes');
      expect(candidates[0].snippet).not.toContain('alice@acme.io');
      expect(candidates[0].referenceUrl).toBe('https://pastebin.com/AbC123xy');
    } finally {
      env.HIBP_API_KEY = prevKey;
    }
  });
});
