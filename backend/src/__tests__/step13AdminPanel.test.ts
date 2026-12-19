import crypto from 'crypto';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { AuditLog } from '../models/AuditLog';
import { SupportTicket } from '../models/SupportTicket';
import { PlatformSetting } from '../models/PlatformSetting';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { BillingInvoice } from '../models/BillingInvoice';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { MonitoringAlert } from '../models/MonitoringAlert';
import { Scan } from '../models/Scan';
import { IntelFinding } from '../models/IntelFinding';
import { BreachCatalog } from '../models/BreachCatalog';
import { Report } from '../models/Report';
import { DeliveryLog } from '../models/DeliveryLog';
import { Integration } from '../models/Integration';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { User } from '../models/User';
import { Organization } from '../models/Organization';
import { LewUser } from '../models/LewUser';
import { VerificationRequest } from '../models/VerificationRequest';
import { OsintCategory } from '../models/OsintCategory';
import { SearchHistory } from '../models/SearchHistory';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { CatalogSyncStatus } from '../models/CatalogSyncStatus';
import * as monitoringQueue from '../queues/monitoringQueue';
import * as integrationQueue from '../queues/integrationQueue';
import * as reportQueue from '../queues/reportQueue';

function makeChain(result: any) {
  const chain: any = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockResolvedValue(result),
    exec: jest.fn().mockResolvedValue(result),
    then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('Step 13: Admin Panel Real Aggregates, Persistence, RBAC & Audit Logs', () => {
  const app = createApp();
  const userId = new Types.ObjectId().toString();
  const adminId = new Types.ObjectId().toString();
  const superAdminId = new Types.ObjectId().toString();

  const userToken = generateAccessToken({ userId, email: 'user@example.com', role: 'user' });
  const adminToken = generateAccessToken({ userId: adminId, email: 'admin@example.com', role: 'admin' });
  const superAdminToken = generateAccessToken({
    userId: superAdminId,
    email: 'super@example.com',
    role: 'super_admin',
  });

  let auditEntries: any[] = [];
  let ticketsStore: any[] = [];
  let settingsDoc: any;
  let plansStore: any[] = [];
  let apiKeysStore: any[] = [];

  beforeEach(() => {
    jest.restoreAllMocks();
    auditEntries = [];
    ticketsStore = [
      {
        _id: new Types.ObjectId(),
        ticketId: '#TK-100001',
        subject: 'Domain DNS verification stuck',
        description: 'TXT record added 2 hours ago.',
        organization: 'AcmeSec',
        requester: 'Alice Ops',
        requesterEmail: 'alice@acmesec.io',
        priority: 'High',
        status: 'Open',
        sla: 'In Progress',
        slaDueAt: new Date(Date.now() + 3600_000),
        firstRespondedAt: null,
        resolvedAt: null,
        assignee: 'Unassigned',
        category: 'Technical',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    settingsDoc = {
      _id: new Types.ObjectId(),
      key: 'global_platform_settings',
      general: {
        platformName: 'BreachRadar',
        contactEmail: 'support@breachradar.com',
        timeZone: 'UTC',
        dateFormat: 'MMM DD, YYYY',
        systemLanguage: 'English',
        defaultLandingPage: 'Dashboard',
        itemsPerPage: 10,
        enableDarkMode: true,
      },
      security: {
        twoFactorAuth: true,
        sessionTimeout: '30 min',
        passwordPolicy: true,
        ipAllowlist: false,
        loginAttemptLimit: '5 Attempts',
        enableAuditLogging: true,
      },
      notifications: {
        emailNotifications: true,
        smsNotifications: false,
        pushNotifications: true,
        dailyDigest: true,
        weeklyReports: true,
      },
      dataRetention: {
        logRetentionPeriod: '180 Days',
        alertRetentionPeriod: '365 Days',
        scanDataRetention: '90 Days',
        reportRetentionPeriod: '730 Days',
        autoCleanOldData: true,
      },
      apiAccess: {
        apiAccess: true,
        apiRateLimit: 'Plan-based',
        apiKeyExpiry: '365 Days',
        webhookSignatureVerification: true,
      },
      systemPreferences: {
        defaultSeverityThreshold: 'Medium',
        autoUpdateThreatFeeds: true,
        enableMaintenanceMode: false,
        maintenanceMessage: "We're under maintenance.",
      },
      backupRecovery: {
        automaticBackups: false,
        backupFrequency: 'Daily',
        lastBackupStatus: 'Not configured',
        lastBackupTime: 'Never',
        backupSize: '0 B',
        restorePoint: 'None',
      },
      updatedBy: 'system',
      toObject() {
        return { ...this };
      },
      save: jest.fn().mockImplementation(async function (this: any) {
        return this;
      }),
    };

    plansStore = [
      {
        _id: new Types.ObjectId(),
        name: 'Starter',
        slug: 'starter',
        monthlyPrice: 29,
        yearlyPrice: 290,
        currency: 'USD',
        isActive: true,
        features: ['Domain Verification', 'Alert Webhooks'],
        domainLimit: 5,
        seatLimit: 5,
        scanLimit: 250,
        searchLimit: 1000,
      },
    ];

    apiKeysStore = [];

    jest.spyOn(AuditLog, 'create').mockImplementation((async (doc: any) => {
      const saved = { _id: new Types.ObjectId(), ...doc, createdAt: new Date() };
      auditEntries.push(saved);
      return saved;
    }) as any);
  });

  // ─── 1. RBAC Enforcement ─────────────────────────────────────────────────────

  describe('RBAC Enforcement (requireRole)', () => {
    it('blocks standard user with 403 on all admin routes', async () => {
      const routes = [
        { method: 'get', path: '/api/admin/overview' },
        { method: 'get', path: '/api/admin/monitoring/summary' },
        { method: 'get', path: '/api/admin/integrations/summary' },
        { method: 'get', path: '/api/admin/settings/summary' },
        { method: 'get', path: '/api/admin/billing/summary' },
        { method: 'get', path: '/api/admin/system-health/summary' },
        { method: 'get', path: '/api/admin/support/summary' },
        { method: 'get', path: '/api/admin/osint/summary' },
      ] as const;

      for (const r of routes) {
        const res = await (request(app) as any)[r.method](r.path).set(
          'Authorization',
          `Bearer ${userToken}`
        );
        expect(res.status).toBe(403);
      }
    });

    it('allows admin on operational reads/support but rejects super_admin-only mutations with 403', async () => {
      jest.spyOn(SupportTicket, 'find').mockImplementation((() => makeChain(ticketsStore)) as any);
      jest.spyOn(User, 'find').mockImplementation((() => makeChain([])) as any);

      const okRes = await request(app)
        .get('/api/admin/support/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(okRes.status).toBe(200);

      const forbiddenMutations = [
        request(app)
          .patch('/api/admin/settings')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ general: { platformName: 'Tampered' } }),
        request(app)
          .post('/api/admin/billing/plans')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ name: 'Pro', slug: 'pro', price: 99 }),
        request(app)
          .post('/api/admin/api-keys')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ name: 'AdminAttempt' }),
        request(app)
          .delete(`/api/admin/support/tickets/${ticketsStore[0]._id}`)
          .set('Authorization', `Bearer ${adminToken}`),
      ];

      const results = await Promise.all(forbiddenMutations);
      for (const res of results) {
        expect(res.status).toBe(403);
      }
    });
  });

  // ─── 2. Real Aggregates Across Controllers ───────────────────────────────────

  describe('Real Database Aggregates', () => {
    it('GET /api/admin/monitoring/summary computes counts strictly from WatchlistItem, Alert, Scan, IntelFinding', async () => {
      jest.spyOn(WatchlistItem, 'countDocuments').mockResolvedValueOnce(14).mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      jest.spyOn(Alert, 'countDocuments').mockResolvedValueOnce(9).mockResolvedValueOnce(5).mockResolvedValueOnce(3);
      jest.spyOn(MonitoringAlert, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(Alert, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            severity: 'Critical',
            status: 'new',
            breachName: 'AcmeDump',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ])) as any);
      jest.spyOn(Scan, 'find').mockImplementation((() =>
        makeChain([{ startedAt: new Date(Date.now() - 4000), finishedAt: new Date() }])) as any);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(4);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(WatchlistItem, 'aggregate').mockResolvedValue([{ _id: 'domain', count: 14 }]);
      jest.spyOn(Alert, 'aggregate').mockResolvedValue([{ _id: 'Critical', count: 3 }]);
      jest.spyOn(MonitoringAlert, 'find').mockImplementation((() => makeChain([])) as any);

      const res = await request(app)
        .get('/api/admin/monitoring/summary?range=24h')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.kpis.activeMonitors.value).toBe(14);
      expect(res.body.data.kpis.eventsDetected.value).toBe('13');
      expect(res.body.data.kpis.criticalEvents.value).toBe(3);
      expect(res.body.data.kpis.falsePositives.value).toBe(1);
      expect(res.body.data.activeAlerts.length).toBeGreaterThan(0);
    });

    it('GET /api/admin/monitoring/scans, dark-web, reports summaries return database aggregates', async () => {
      jest.spyOn(Scan, 'countDocuments').mockResolvedValueOnce(20).mockResolvedValueOnce(18).mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
      jest.spyOn(WatchlistItem, 'countDocuments').mockResolvedValue(5);
      jest.spyOn(Alert, 'countDocuments').mockResolvedValue(2);
      jest.spyOn(Alert, 'aggregate').mockResolvedValue([{ _id: 'Critical', count: 2 }]);
      jest.spyOn(Scan, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(Scan, 'aggregate').mockResolvedValue([{ _id: null, itemsScanned: 45, newFindings: 3 }]);
      jest.spyOn(WatchlistItem, 'aggregate').mockResolvedValue([{ _id: 'domain', count: 5 }]);
      jest.spyOn(WatchlistItem, 'find').mockImplementation((() => makeChain([])) as any);

      const scanRes = await request(app)
        .get('/api/admin/monitoring/scans/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(scanRes.status).toBe(200);
      expect(scanRes.body.data.kpis.totalScans.value).toBe('20');
      expect(scanRes.body.data.kpis.assetsScanned.value).toBe('45');

      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValueOnce(7).mockResolvedValueOnce(2).mockResolvedValueOnce(5).mockResolvedValueOnce(3);
      jest.spyOn(WatchlistItem, 'distinct').mockResolvedValue(['a***@acme.io']);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(IntelFinding, 'aggregate').mockResolvedValue([{ _id: 'paste', count: 7 }]);
      jest.spyOn(BreachCatalog, 'countDocuments').mockResolvedValue(1176);

      const dwRes = await request(app)
        .get('/api/admin/monitoring/dark-web/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dwRes.status).toBe(200);
      expect(dwRes.body.data.kpis.totalMentions.value).toBe('7');
      expect(dwRes.body.data.kpis.dataBreachMentions.value).toBe(3);

      jest.spyOn(Report, 'countDocuments').mockResolvedValueOnce(12).mockResolvedValueOnce(10).mockResolvedValueOnce(1).mockResolvedValueOnce(1);
      jest.spyOn(DeliveryLog, 'countDocuments').mockResolvedValueOnce(4).mockResolvedValueOnce(0);
      jest.spyOn(Report, 'aggregate').mockResolvedValue([{ _id: null, totalBytes: 2048, count: 8 }]);
      jest.spyOn(Report, 'find').mockImplementation((() => makeChain([])) as any);

      const repRes = await request(app)
        .get('/api/admin/monitoring/reports/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(repRes.status).toBe(200);
      expect(repRes.body.data.kpis.reportsGenerated.value).toBe('12');
    });

    it('GET /api/admin/integrations/summary masks config secrets and returns DB counts', async () => {
      jest.spyOn(Integration, 'countDocuments').mockResolvedValueOnce(3).mockResolvedValueOnce(2).mockResolvedValueOnce(2).mockResolvedValueOnce(0).mockResolvedValueOnce(1);
      jest.spyOn(Integration, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            name: 'SOC Webhook',
            type: 'webhook',
            enabled: true,
            status: 'active',
            encryptedConfig: 'SECRET_CIPHERTEXT',
            configHint: 'https://hooks.example.com/...8f21',
            owner: { name: 'SecOps', email: 'sec@example.com' },
            updatedAt: new Date(),
          },
        ])) as any);
      jest.spyOn(DeliveryLog, 'countDocuments').mockResolvedValueOnce(11).mockResolvedValueOnce(10).mockResolvedValueOnce(1);
      jest.spyOn(DeliveryLog, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(Integration, 'aggregate').mockResolvedValue([{ _id: 'webhook', count: 3 }]);
      jest.spyOn(DeliveryLog, 'aggregate').mockResolvedValue([]);

      const res = await request(app)
        .get('/api/admin/integrations/summary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.kpis.totalIntegrations.value).toBe(3);
      expect(JSON.stringify(res.body)).not.toContain('SECRET_CIPHERTEXT');
    });

    it('GET /api/admin/osint/summary & categories return real DB counts', async () => {
      jest.spyOn(User, 'countDocuments').mockResolvedValue(42);
      jest.spyOn(VerificationRequest, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(VerificationRequest, 'countDocuments').mockResolvedValue(2);
      jest.spyOn(LewUser, 'countDocuments').mockResolvedValueOnce(6).mockResolvedValueOnce(1).mockResolvedValueOnce(0).mockResolvedValueOnce(0);
      jest.spyOn(LewUser, 'aggregate').mockResolvedValue([]);
      jest.spyOn(Subscription, 'countDocuments').mockResolvedValue(7);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(15);
      jest.spyOn(SearchHistory, 'countDocuments').mockResolvedValue(33);
      jest.spyOn(DomainSearchHistory, 'countDocuments').mockResolvedValue(19);
      jest.spyOn(IntelFinding, 'aggregate').mockResolvedValue([{ _id: 'paste', count: 5 }]);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(AuditLog, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(OsintCategory, 'countDocuments').mockResolvedValue(4);

      const osintRes = await request(app)
        .get('/api/admin/osint/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(osintRes.status).toBe(200);
      expect(osintRes.body.data.kpis.totalUsers).toBe(42);
      expect(osintRes.body.data.kpis.lewVerifiedUsers).toBe(6);

      jest.spyOn(OsintCategory, 'aggregate').mockResolvedValue([]);
      const catRes = await request(app)
        .get('/api/admin/osint/categories/summary')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(catRes.status).toBe(200);
      expect(catRes.body.data.totalCategories).toBe(4);
    });
  });

  // ─── 3. Persistence, System Health, Support CRUD & Audit Logs ───────────────

  describe('Persistence, CRUD, Health Checks & Audit Trail', () => {
    it('GET and PATCH /api/admin/settings persist PlatformSetting changes and write an audit entry', async () => {
      jest.spyOn(PlatformSetting, 'findOne').mockResolvedValue(settingsDoc);
      jest.spyOn(ApiKey, 'countDocuments').mockResolvedValue(2);
      jest.spyOn(Integration, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(5);
      jest.spyOn(User, 'countDocuments').mockResolvedValue(10);

      const getRes = await request(app)
        .get('/api/admin/settings/summary')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.settings.general.platformName).toBe('BreachRadar');

      const patchRes = await request(app)
        .patch('/api/admin/settings')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          general: { platformName: 'BreachRadar Enterprise' },
          systemPreferences: { enableMaintenanceMode: true },
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.settings.general.platformName).toBe('BreachRadar Enterprise');
      expect(patchRes.body.settings.systemPreferences.enableMaintenanceMode).toBe(true);
      expect(settingsDoc.save).toHaveBeenCalled();

      // Re-reading returns the updated persisted settingsDoc
      const getAfterRes = await request(app)
        .get('/api/admin/settings/summary')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(getAfterRes.body.settings.general.platformName).toBe('BreachRadar Enterprise');

      // Audit entry recorded
      expect(auditEntries.some((a) => a.action === 'settings.updated')).toBe(true);
    });

    it('POST/GET/PATCH/DELETE /api/admin/support/tickets executes real CRUD and writes audit logs', async () => {
      jest.spyOn(SupportTicket, 'create').mockImplementation((async (doc: any) => {
        const created = {
          _id: new Types.ObjectId(),
          ...doc,
          createdAt: new Date(),
          updatedAt: new Date(),
          toObject() {
            return this;
          },
        };
        ticketsStore.unshift(created);
        return created;
      }) as any);
      jest.spyOn(SupportTicket, 'find').mockImplementation((() => makeChain(ticketsStore)) as any);
      jest.spyOn(SupportTicket, 'countDocuments').mockImplementation((async () => ticketsStore.length) as any);
      jest.spyOn(SupportTicket, 'findById').mockImplementation((async (id: string) => {
        const doc = ticketsStore.find((t) => String(t._id) === String(id));
        if (!doc) return null;
        doc.save = jest.fn().mockResolvedValue(doc);
        doc.toObject = () => doc;
        return doc;
      }) as any);
      jest.spyOn(SupportTicket, 'findByIdAndDelete').mockImplementation((async (id: string) => {
        const idx = ticketsStore.findIndex((t) => String(t._id) === String(id));
        if (idx === -1) return null;
        return ticketsStore.splice(idx, 1)[0];
      }) as any);

      const createRes = await request(app)
        .post('/api/admin/support/tickets')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          subject: 'SSO metadata upload issue',
          requester: 'Jordan Lead',
          priority: 'High',
          category: 'Account & Billing',
        });
      expect(createRes.status).toBe(201);
      const createdId = createRes.body.ticket.id;

      const listRes = await request(app)
        .get('/api/admin/support/tickets')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.some((t: any) => t.id === createdId)).toBe(true);

      const patchRes = await request(app)
        .patch(`/api/admin/support/tickets/${createdId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'Resolved', assignee: 'admin@example.com' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.ticket.status).toBe('Resolved');

      const delRes = await request(app)
        .delete(`/api/admin/support/tickets/${createdId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(delRes.status).toBe(200);

      const actions = auditEntries.map((a) => a.action);
      expect(actions).toContain('support.ticket_created');
      expect(actions).toContain('support.ticket_updated');
      expect(actions).toContain('support.ticket_deleted');
    });

    it('POST /api/admin/billing/plans saves plan and writes audit entry', async () => {
      jest.spyOn(SubscriptionPlan, 'findOne').mockResolvedValue(plansStore[0] as any);
      jest.spyOn(SubscriptionPlan, 'findByIdAndUpdate').mockResolvedValue({
        ...plansStore[0],
        monthlyPrice: 39,
      } as any);

      const res = await request(app)
        .post('/api/admin/billing/plans')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'Starter', slug: 'starter', price: 39, status: 'Active' });

      expect(res.status).toBe(200);
      expect(auditEntries.some((a) => a.action === 'billing.plan_updated')).toBe(true);
    });

    it('POST /api/admin/api-keys hashes key with SHA-256, returns rawSecretToken once, and revoke audits', async () => {
      jest.spyOn(ApiKey, 'create').mockImplementation((async (doc: any) => {
        const created = {
          _id: new Types.ObjectId(),
          ...doc,
          createdAt: new Date(),
        };
        apiKeysStore.push(created);
        return created;
      }) as any);
      jest.spyOn(ApiKey, 'findByIdAndUpdate').mockImplementation(((id: string) => {
        const hit = apiKeysStore.find((k) => String(k._id) === String(id));
        return makeChain(hit ? { ...hit, revokedAt: new Date() } : null);
      }) as any);

      const createRes = await request(app)
        .post('/api/admin/api-keys')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'SIEM Collector', scopes: ['breaches:read'] });

      expect(createRes.status).toBe(201);
      expect(createRes.body.rawSecretToken).toMatch(/^br_live_/);
      const expectedHash = crypto.createHash('sha256').update(createRes.body.rawSecretToken).digest('hex');
      expect(apiKeysStore[0].hashedKey).toBe(expectedHash);

      const revokeRes = await request(app)
        .post(`/api/admin/api-keys/${createRes.body.data.id}/revoke`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(revokeRes.status).toBe(200);
      expect(auditEntries.map((a) => a.action)).toEqual(
        expect.arrayContaining(['api_key.created', 'api_key.revoked'])
      );
    });

    it('PATCH /api/admin/monitoring/alerts/:id updates MonitoringAlert and writes audit log', async () => {
      const maId = new Types.ObjectId();
      jest.spyOn(MonitoringAlert, 'findByIdAndUpdate').mockResolvedValue({
        _id: maId,
        title: 'Suspicious paste spike',
        status: 'resolved',
      } as any);

      const res = await request(app)
        .patch(`/api/admin/monitoring/alerts/${maId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'resolved' });

      expect(res.status).toBe(200);
      expect(auditEntries.some((a) => a.action === 'monitoring.alert_updated')).toBe(true);
    });

    it('GET /api/admin/system-health/summary reports live service checks, queues, sync status, and alerts', async () => {
      jest.spyOn(monitoringQueue, 'isQueueAvailable').mockResolvedValue(false);
      jest.spyOn(integrationQueue, 'isIntegrationQueueAvailable').mockResolvedValue(false);
      jest.spyOn(reportQueue, 'isReportQueueAvailable').mockResolvedValue(false);
      jest.spyOn(CatalogSyncStatus, 'findOne').mockImplementation((() => makeChain(null)) as any);
      jest.spyOn(MonitoringAlert, 'countDocuments').mockResolvedValue(0);

      const res = await request(app)
        .get('/api/admin/system-health/summary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.kpis).toBeDefined();
      expect(Array.isArray(res.body.services)).toBe(true);
      expect(res.body.services.some((s: any) => s.id === 'srv-mongo')).toBe(true);
      expect(res.body.queues.monitoring).toBeDefined();
      expect(res.body.queues.integration).toBeDefined();
      expect(res.body.queues.reports).toBeDefined();
      expect(res.body.providers).toBeDefined();
    });

    it('GET /api/admin/audit-logs escapes regex special characters to prevent ReDoS/regex errors', async () => {
      jest.spyOn(AuditLog, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(0);

      const res = await request(app)
        .get('/api/admin/audit-logs?q=(a%2B)%2B%5B')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });

    it('GET /api/admin/overview aggregates real platform collections', async () => {
      jest.spyOn(User, 'countDocuments').mockResolvedValueOnce(100).mockResolvedValueOnce(90);
      jest.spyOn(Organization, 'countDocuments').mockResolvedValue(12);
      jest.spyOn(Scan, 'countDocuments').mockResolvedValue(200);
      jest.spyOn(Alert, 'countDocuments').mockResolvedValueOnce(9).mockResolvedValueOnce(4);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(9);
      jest.spyOn(WatchlistItem, 'countDocuments').mockResolvedValue(30);
      jest.spyOn(BreachCatalog, 'countDocuments').mockResolvedValue(1176);
      jest.spyOn(SupportTicket, 'countDocuments').mockResolvedValue(2);
      jest.spyOn(BillingInvoice, 'aggregate').mockResolvedValue([{ totalCents: 149900 }]);
      jest.spyOn(Subscription, 'aggregate').mockResolvedValue([{ totalMrr: 499 }]);
      jest.spyOn(Alert, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(Organization, 'aggregate').mockResolvedValue([]);

      const res = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.kpis.totalUsers).toBe(100);
      expect(res.body.data.kpis.revenueThisMonth).toBe(1499);
      expect(res.body.data.kpis.catalogCount).toBe(1176);
      expect(res.body.data.kpis.openAlerts).toBe(4);
      expect(res.body.data.kpis.openTickets).toBe(2);
    });
  });
});
