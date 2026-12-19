import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { maskEmail, maskIdProof, maskIp } from '../utils/adminMasking';
import { User } from '../models/User';
import { Team } from '../models/Team';
import { Invitation } from '../models/Invitation';
import { AuditLog } from '../models/AuditLog';
import { ApiKey } from '../models/ApiKey';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { MonitoringAlert } from '../models/MonitoringAlert';
import { Scan } from '../models/Scan';
import { IntelFinding } from '../models/IntelFinding';
import { BreachCatalog } from '../models/BreachCatalog';
import { Integration } from '../models/Integration';
import { DeliveryLog } from '../models/DeliveryLog';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { VerificationRequest } from '../models/VerificationRequest';
import { LewUser } from '../models/LewUser';
import { OsintCategory } from '../models/OsintCategory';
import { SearchHistory } from '../models/SearchHistory';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { Subscription } from '../models/Subscription';
import { SupportTicket } from '../models/SupportTicket';
import { Report } from '../models/Report';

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

describe('Admin Panel Batch 0 Fixes: RBAC, Field Names, Multi-Model Alerts, Badges & PII Masking', () => {
  const app = createApp();
  const adminId = new Types.ObjectId().toString();
  const superAdminId = new Types.ObjectId().toString();

  const adminToken = generateAccessToken({
    userId: adminId,
    email: 'plainadmin@breachradar.test',
    role: 'admin',
  });
  const superAdminToken = generateAccessToken({
    userId: superAdminId,
    email: 'superadmin@breachradar.test',
    role: 'super_admin',
  });

  let auditEntries: any[] = [];

  beforeEach(() => {
    jest.restoreAllMocks();
    auditEntries = [];
    jest.spyOn(AuditLog, 'create').mockImplementation((async (doc: any) => {
      const saved = { _id: new Types.ObjectId(), ...doc, createdAt: new Date() };
      auditEntries.push(saved);
      return saved;
    }) as any);
  });

  // ─── 1. Invitation RBAC ──────────────────────────────────────────────────────

  describe('POST /api/admin/invitations role restrictions', () => {
    it('rejects plain admin inviting admin or super_admin with 403 FORBIDDEN', async () => {
      const findUserSpy = jest.spyOn(User, 'findOne');

      const resAdmin = await request(app)
        .post('/api/admin/invitations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'alice.secops@example.com', role: 'admin' });

      expect(resAdmin.status).toBe(403);
      expect(resAdmin.body.error.code).toBe('FORBIDDEN');

      const resSuper = await request(app)
        .post('/api/admin/invitations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'bob.owner@example.com', role: 'super_admin' });

      expect(resSuper.status).toBe(403);
      expect(resSuper.body.error.code).toBe('FORBIDDEN');
      expect(findUserSpy).not.toHaveBeenCalled();
    });

    it('allows plain admin to invite a user and masks returned email', async () => {
      jest.spyOn(User, 'findOne').mockResolvedValue(null as any);
      jest.spyOn(Invitation, 'findOne').mockResolvedValue(null as any);
      jest.spyOn(Invitation, 'create').mockImplementation((async (doc: any) => ({
        _id: new Types.ObjectId(),
        ...doc,
        toJSON() {
          return { ...this, id: String(this._id) };
        },
      })) as any);

      const res = await request(app)
        .post('/api/admin/invitations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'john.member@example.com', role: 'user' });

      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe('user');
      expect(res.body.data.email).toBe('j***@example.com');
      expect(JSON.stringify(res.body)).not.toContain('john.member@example.com');
      expect(auditEntries).toHaveLength(1);
      expect(auditEntries[0].meta?.email).toBe('j***@example.com');
    });

    it('allows super_admin to invite admin or super_admin', async () => {
      jest.spyOn(User, 'findOne').mockResolvedValue(null as any);
      jest.spyOn(Invitation, 'findOne').mockResolvedValue(null as any);
      jest.spyOn(Invitation, 'create').mockImplementation((async (doc: any) => ({
        _id: new Types.ObjectId(),
        ...doc,
        toJSON() {
          return { ...this, id: String(this._id) };
        },
      })) as any);

      const res = await request(app)
        .post('/api/admin/invitations')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ email: 'newadmin@example.com', role: 'admin' });

      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe('admin');
      expect(res.body.data.email).toBe('n***@example.com');
    });
  });

  // ─── 2. Field-Name Bugs Fixed (Monitoring, Integrations, OSINT) ────────────

  describe('Schema field alignment (monitoring, integrations, osint)', () => {
    it('monitoring summary queries WatchlistItem scanState:"scan_failed" and tags activeAlerts with sourceType', async () => {
      const watchCountSpy = jest
        .spyOn(WatchlistItem, 'countDocuments')
        .mockResolvedValueOnce(10) // active
        .mockResolvedValueOnce(2) // paused
        .mockResolvedValueOnce(3); // scan_failed
      jest.spyOn(WatchlistItem, 'aggregate').mockResolvedValue([{ _id: 'email', count: 10 }]);
      jest.spyOn(Alert, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(Alert, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(Alert, 'aggregate').mockResolvedValue([]);
      jest.spyOn(Scan, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(MonitoringAlert, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(MonitoringAlert, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            title: 'Suspicious Token Activity',
            source: 'Watchlist Engine',
            asset: 'example.com',
            severity: 'High',
            status: 'active',
            triggeredAt: new Date(),
            details: 'Matched test pattern',
          },
        ])) as any);

      const res = await request(app)
        .get('/api/admin/monitoring/summary?range=24h')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(watchCountSpy).toHaveBeenCalledWith({ scanState: 'scan_failed' });
      const errBucket = res.body.data.monitoringHealth.find((m: any) => m.name === 'Error');
      expect(errBucket.value).toBe(3);
      expect(res.body.data.activeAlerts[0].sourceType).toBe('MonitoringAlert');
    });

    it('threats summary reads BreachCatalog breachedDate and recordsCount (not legacy breachDate/pwnCount)', async () => {
      jest.spyOn(Alert, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(Alert, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(Alert, 'aggregate').mockResolvedValue([]);
      jest.spyOn(BreachCatalog, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            name: 'MassiveCorp',
            domain: 'massivecorp.test',
            breachedDate: new Date('2024-06-15T00:00:00.000Z'),
            recordsCount: 2500000,
            isVerified: true,
          },
        ])) as any);

      const res = await request(app)
        .get('/api/admin/monitoring/threats/summary?range=24h')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const feed = res.body.data.threatIntelFeed;
      expect(feed).toHaveLength(1);
      expect(feed[0].subtitle).toContain('2,500,000 records');
      expect(feed[0].timeAgo).not.toBe('Date not reported');
      expect(feed[0].severity).toBe('critical');
    });

    it('scans summary reads WatchlistItem lastCheckedAt and dark-web summary uses distinct valueHash', async () => {
      jest.spyOn(Scan, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(Scan, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            status: 'completed',
            itemsScanned: 5,
            newFindings: 1,
            owner: { name: 'Analyst', email: 'analyst@secretcorp.io' },
            startedAt: new Date(Date.now() - 3000),
            finishedAt: new Date(),
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(Scan, 'aggregate').mockResolvedValue([{ _id: null, itemsScanned: 5, newFindings: 1 }]);
      jest.spyOn(WatchlistItem, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(WatchlistItem, 'aggregate').mockResolvedValue([]);
      jest.spyOn(WatchlistItem, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            type: 'email',
            status: 'active',
            lastCheckedAt: new Date(Date.now() - 120_000),
            updatedAt: new Date(),
          },
        ])) as any);
      jest.spyOn(Alert, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(Alert, 'aggregate').mockResolvedValue([]);

      const scansRes = await request(app)
        .get('/api/admin/monitoring/scans/summary?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(scansRes.status).toBe(200);
      expect(scansRes.body.data.scheduledScans[0].nextRun).toMatch(/^Last: /);
      expect(JSON.stringify(scansRes.body)).not.toContain('analyst@secretcorp.io');

      const distinctSpy = jest.spyOn(WatchlistItem, 'distinct').mockResolvedValue(['hash1', 'hash2']);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(IntelFinding, 'aggregate').mockResolvedValue([]);
      jest.spyOn(BreachCatalog, 'countDocuments').mockResolvedValue(1176);

      const dwRes = await request(app)
        .get('/api/admin/monitoring/dark-web/summary?range=30d')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(dwRes.status).toBe(200);
      expect(distinctSpy).toHaveBeenCalledWith('valueHash');
      expect(dwRes.body.data.kpis.domainsMentioned.value).toBe('2');
    });

    it('integrations summary uses Integration status enum (active, failing, disabled) and masks ownerEmail', async () => {
      const countSpy = jest
        .spyOn(Integration, 'countDocuments')
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1);
      jest.spyOn(Integration, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            name: 'SOC Webhook',
            type: 'webhook',
            enabled: true,
            status: 'failing',
            configHint: 'https://hooks.example.com/***99',
            owner: { name: 'SecOps', email: 'secops@tenant.com' },
            updatedAt: new Date(),
          },
        ])) as any);
      jest.spyOn(Integration, 'aggregate').mockResolvedValue([{ _id: 'webhook', count: 3 }]);
      jest.spyOn(DeliveryLog, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(DeliveryLog, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(DeliveryLog, 'aggregate').mockResolvedValue([]);

      const res = await request(app)
        .get('/api/admin/integrations/summary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(countSpy).toHaveBeenCalledWith({ status: 'active', enabled: true });
      expect(countSpy).toHaveBeenCalledWith({ status: 'failing', enabled: true });
      expect(countSpy).toHaveBeenCalledWith({ $or: [{ enabled: false }, { status: 'disabled' }] });
      expect(res.body.data.kpis.lastSyncStatus.value).toBe('Failing');
      expect(res.body.data.integrationsList[0].status).toBe('failing');
      expect(res.body.data.integrationsList[0].ownerEmail).toBe('s***@tenant.com');
      expect(JSON.stringify(res.body)).not.toContain('secops@tenant.com');
    });

    it('osint summary aggregates real IntelFinding category enum values (dark_web, paste, brand_keyword, osint)', async () => {
      jest.spyOn(User, 'countDocuments').mockResolvedValue(12);
      jest.spyOn(VerificationRequest, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(VerificationRequest, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(LewUser, 'countDocuments').mockResolvedValue(0);
      jest.spyOn(LewUser, 'aggregate').mockResolvedValue([]);
      jest.spyOn(Subscription, 'countDocuments').mockResolvedValue(3);
      jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(9);
      jest.spyOn(SearchHistory, 'countDocuments').mockResolvedValue(5);
      jest.spyOn(DomainSearchHistory, 'countDocuments').mockResolvedValue(4);
      jest.spyOn(IntelFinding, 'aggregate').mockResolvedValue([
        { _id: 'dark_web', count: 4 },
        { _id: 'paste', count: 2 },
        { _id: 'brand_keyword', count: 1 },
        { _id: 'osint', count: 2 },
      ]);
      jest.spyOn(IntelFinding, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(AuditLog, 'find').mockImplementation((() => makeChain([])) as any);

      const res = await request(app)
        .get('/api/admin/osint/summary')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const topIntel: Array<{ name: string; count: number }> = res.body.data.topIntel;
      expect(topIntel.find((r) => r.name === 'Dark Web & Breach Catalog Intel')?.count).toBe(4);
      expect(topIntel.find((r) => r.name === 'Paste & Brand Mentions')?.count).toBe(3);
      expect(topIntel.find((r) => r.name === 'OSINT Infrastructure & Certs')?.count).toBe(2);
    });
  });

  // ─── 3. Multi-Model Alert Status Update ──────────────────────────────────────

  describe('PATCH /api/admin/monitoring/alerts/:id multi-model updates', () => {
    it('updates Alert when sourceType is Alert (or found in Alert) and maps status', async () => {
      const id = new Types.ObjectId().toString();
      const monSpy = jest.spyOn(MonitoringAlert, 'findByIdAndUpdate').mockResolvedValue(null as any);
      const alertSpy = jest
        .spyOn(Alert, 'findByIdAndUpdate')
        .mockResolvedValue({ _id: id, status: 'read', breachName: 'Adobe' } as any);

      const res = await request(app)
        .patch(`/api/admin/monitoring/alerts/${id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'investigating', sourceType: 'Alert' });

      expect(res.status).toBe(200);
      expect(monSpy).not.toHaveBeenCalled();
      expect(alertSpy).toHaveBeenCalledWith(id, { $set: { status: 'read' } }, { new: true });
      expect(res.body.sourceType).toBe('Alert');
      expect(auditEntries[0].resource).toBe('alert');
    });

    it('updates IntelFinding when sourceType is IntelFinding and maps status', async () => {
      const id = new Types.ObjectId().toString();
      const findingSpy = jest
        .spyOn(IntelFinding, 'findByIdAndUpdate')
        .mockResolvedValue({ _id: id, status: 'reviewing', title: 'Leak hit' } as any);

      const res = await request(app)
        .patch(`/api/admin/monitoring/alerts/${id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'investigating', sourceType: 'IntelFinding' });

      expect(res.status).toBe(200);
      expect(findingSpy).toHaveBeenCalledWith(id, { $set: { status: 'reviewing' } }, { new: true });
      expect(res.body.sourceType).toBe('IntelFinding');
      expect(auditEntries[0].resource).toBe('intel_finding');
    });

    it('falls back across MonitoringAlert -> Alert -> IntelFinding when sourceType omitted and returns 404 if missing everywhere', async () => {
      const id = new Types.ObjectId().toString();
      jest.spyOn(MonitoringAlert, 'findByIdAndUpdate').mockResolvedValue(null as any);
      jest.spyOn(Alert, 'findByIdAndUpdate').mockResolvedValue(null as any);
      jest.spyOn(IntelFinding, 'findByIdAndUpdate').mockResolvedValue(null as any);

      const res = await request(app)
        .patch(`/api/admin/monitoring/alerts/${id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'resolved' });

      expect(res.status).toBe(404);
    });
  });

  // ─── 4. Sidebar Counts Badges ────────────────────────────────────────────────

  describe('GET /api/admin/_counts real badges', () => {
    it('returns real LewUser count, openTickets count, and true/false hasNewAuditLogs based on 24h logs', async () => {
      const origReady = mongoose.connection.readyState;
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      try {
        jest.spyOn(Team, 'find').mockImplementation((() => makeChain([])) as any);
        jest.spyOn(Team, 'countDocuments').mockResolvedValue(2);
        jest.spyOn(User, 'aggregate').mockResolvedValue([]);
        jest.spyOn(User, 'countDocuments').mockResolvedValueOnce(15).mockResolvedValueOnce(1);
        jest.spyOn(VerificationRequest, 'countDocuments').mockResolvedValue(3);
        jest.spyOn(Alert, 'countDocuments').mockResolvedValue(2);
        jest.spyOn(MonitoringAlert, 'countDocuments').mockResolvedValue(1);
        jest.spyOn(SupportTicket, 'countDocuments').mockResolvedValue(4);
        jest.spyOn(IntelFinding, 'countDocuments').mockResolvedValue(5);
        jest.spyOn(LewUser, 'countDocuments').mockResolvedValue(9);
        jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(6);

        const resWithNew = await request(app)
          .get('/api/admin/_counts')
          .set('Authorization', `Bearer ${adminToken}`);

        expect(resWithNew.status).toBe(200);
        expect(resWithNew.body.data).toMatchObject({
          pendingVerifications: 3,
          openLewUsers: 9,
          openAlerts: 8,
          openTickets: 4,
          hasNewAuditLogs: true,
          newAuditLogsCount: 6,
        });

        jest.spyOn(User, 'countDocuments').mockResolvedValueOnce(15).mockResolvedValueOnce(0);
        jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(0);

        const resNoNew = await request(app)
          .get('/api/admin/_counts')
          .set('Authorization', `Bearer ${adminToken}`);

        expect(resNoNew.status).toBe(200);
        expect(resNoNew.body.data.hasNewAuditLogs).toBe(false);
        expect(resNoNew.body.data.newAuditLogsCount).toBe(0);
      } finally {
        Object.defineProperty(mongoose.connection, 'readyState', { value: origReady, configurable: true });
      }
    });
  });

  // ─── 5. PII Masking & Super-Admin Audited Reveal ─────────────────────────────

  describe('PII masking helper, masked endpoints & audited POST /api/admin/pii/reveal', () => {
    it('masks email, IP addresses, and ID proof numbers consistently', () => {
      expect(maskEmail('alice.smith@company.org')).toBe('a***@company.org');
      expect(maskIp('192.168.10.42')).toBe('192.168.10.***');
      expect(maskIp('::ffff:10.0.0.55')).toBe('::ffff:10.0.0.***');
      expect(maskIdProof('BADGE-998877')).toBe('********8877');
    });

    it('masks sensitive PII across admin list endpoints (users, audit logs, api keys, support, osint)', async () => {
      const uid = new Types.ObjectId();
      jest.spyOn(User, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: uid,
            name: 'Target Person',
            email: 'sensitive.user@victim.io',
            role: 'user',
            status: 'active',
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(User, 'countDocuments').mockResolvedValue(1);

      const usersRes = await request(app)
        .get('/api/admin/users')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(usersRes.status).toBe(200);
      expect(usersRes.body.data[0].email).toBe('s***@victim.io');
      expect(JSON.stringify(usersRes.body)).not.toContain('sensitive.user@victim.io');

      jest.spyOn(AuditLog, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            actor: { userId: uid, email: 'operator@corp.net', role: 'admin' },
            action: 'user.updated',
            resource: 'user',
            ip: '203.0.113.77',
            riskLevel: 'low',
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(AuditLog, 'countDocuments').mockResolvedValue(1);

      const logsRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(logsRes.status).toBe(200);
      expect(logsRes.body.data[0].user.email).toBe('o***@corp.net');
      expect(logsRes.body.data[0].ipAddress).toBe('203.0.113.***');
      expect(JSON.stringify(logsRes.body)).not.toContain('operator@corp.net');
      expect(JSON.stringify(logsRes.body)).not.toContain('203.0.113.77');

      jest.spyOn(ApiKey, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            name: 'SIEM Key',
            prefix: 'br_live_1234',
            last4: '5678',
            scopes: ['breaches:read'],
            status: 'active',
            owner: { name: 'Key Owner', email: 'keyowner@acme.io' },
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(ApiKey, 'countDocuments').mockResolvedValue(1);
      jest.spyOn(ApiUsageDaily, 'aggregate').mockResolvedValue([]);

      const keysRes = await request(app)
        .get('/api/admin/api-keys')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(keysRes.status).toBe(200);
      expect(keysRes.body.data[0].ownerEmail).toBe('k***@acme.io');
      expect(JSON.stringify(keysRes.body)).not.toContain('keyowner@acme.io');

      jest.spyOn(LewUser, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            name: 'Detective Jane',
            email: 'detective@police.gov',
            idProofNumber: 'LEO-884422',
            status: 'verified',
            organization: 'Metro PD',
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(LewUser, 'countDocuments').mockResolvedValue(1);

      const lewRes = await request(app)
        .get('/api/admin/osint/users')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(lewRes.status).toBe(200);
      expect(lewRes.body.data[0].email).toBe('d***@police.gov');
      expect(lewRes.body.data[0].idProofNumber).toBe('******4422');
      expect(JSON.stringify(lewRes.body)).not.toContain('detective@police.gov');
      expect(JSON.stringify(lewRes.body)).not.toContain('LEO-884422');

      jest.spyOn(SupportTicket, 'find').mockImplementation((() =>
        makeChain([
          {
            _id: new Types.ObjectId(),
            ticketId: '#TK-777',
            subject: 'Need SSO',
            requester: 'Sam',
            requesterEmail: 'sam.vip@enterprise.io',
            status: 'Open',
            priority: 'High',
            createdAt: new Date(),
          },
        ])) as any);
      jest.spyOn(SupportTicket, 'countDocuments').mockResolvedValue(1);

      const supRes = await request(app)
        .get('/api/admin/support/tickets')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(supRes.status).toBe(200);
      expect(supRes.body.data[0].requesterEmail).toBe('s***@enterprise.io');
      expect(JSON.stringify(supRes.body)).not.toContain('sam.vip@enterprise.io');
    });

    it('restricts POST /api/admin/pii/reveal to super_admin and writes high-risk AuditLog without plaintext PII', async () => {
      const targetId = new Types.ObjectId().toString();

      const forbiddenRes = await request(app)
        .post('/api/admin/pii/reveal')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ resource: 'user', id: targetId });
      expect(forbiddenRes.status).toBe(403);

      jest.spyOn(User, 'findById').mockImplementation((() =>
        makeChain({ _id: targetId, email: 'confidential@secret.org' })) as any);

      const userRevealRes = await request(app)
        .post('/api/admin/pii/reveal')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resource: 'user', id: targetId });

      expect(userRevealRes.status).toBe(200);
      expect(userRevealRes.body.data.email).toBe('confidential@secret.org');
      expect(auditEntries).toHaveLength(1);
      expect(auditEntries[0].action).toBe('pii.revealed');
      expect(auditEntries[0].riskLevel).toBe('high');
      expect(auditEntries[0].resource).toBe('user');
      expect(auditEntries[0].resourceId).toBe(targetId);
      expect(JSON.stringify(auditEntries[0])).not.toContain('confidential@secret.org');

      const logId = new Types.ObjectId().toString();
      jest.spyOn(AuditLog, 'findById').mockImplementation((() =>
        makeChain({ _id: logId, actor: { email: 'root@org.dev' }, ip: '198.51.100.42' })) as any);

      const logRevealRes = await request(app)
        .post('/api/admin/pii/reveal')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resource: 'audit_log', id: logId });

      expect(logRevealRes.status).toBe(200);
      expect(logRevealRes.body.data.email).toBe('root@org.dev');
      expect(logRevealRes.body.data.ipAddress).toBe('198.51.100.42');

      const vrId = new Types.ObjectId().toString();
      jest.spyOn(VerificationRequest, 'findById').mockImplementation((() =>
        makeChain({ _id: vrId, email: 'officer@agency.gov', idProofNumber: 'GOV-991122' })) as any);

      const vrRevealRes = await request(app)
        .post('/api/admin/pii/reveal')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resource: 'verification_request', id: vrId });

      expect(vrRevealRes.status).toBe(200);
      expect(vrRevealRes.body.data.email).toBe('officer@agency.gov');
      expect(vrRevealRes.body.data.idProofNumber).toBe('GOV-991122');

      const repId = new Types.ObjectId().toString();
      jest.spyOn(Report, 'findById').mockImplementation((() =>
        makeChain({ _id: repId, owner: { email: 'repowner@company.com' } })) as any);

      const repRevealRes = await request(app)
        .post('/api/admin/pii/reveal')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resource: 'report', id: repId });

      expect(repRevealRes.status).toBe(200);
      expect(repRevealRes.body.data.email).toBe('repowner@company.com');
    });
  });

  // ─── 6. Role-aware admin UI / category delete remains superAdminOnly ────────

  describe('Existing superAdminOnly guards stay enforced for plain admin', () => {
    it('rejects plain admin deleting an OSINT category while allowing GET categories', async () => {
      jest.spyOn(OsintCategory, 'find').mockImplementation((() => makeChain([])) as any);
      jest.spyOn(OsintCategory, 'countDocuments').mockResolvedValue(0);

      const listRes = await request(app)
        .get('/api/admin/osint/categories')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);

      const delRes = await request(app)
        .delete(`/api/admin/osint/categories/${new Types.ObjectId().toString()}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(403);
    });
  });
});
