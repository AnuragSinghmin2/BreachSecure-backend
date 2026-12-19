import dns from 'dns';
import { EventEmitter } from 'events';
import https from 'https';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { env, isAllowPrivateIntegrationTargetsActive, validateEnv } from '../config/env';
import { INTEGRATION_CONFIG } from '../config/integration.config';
import { Integration } from '../models/Integration';
import { DeliveryLog } from '../models/DeliveryLog';
import { User } from '../models/User';
import { emailService } from '../services/email.service';
import { integrationDeliveryService } from '../services/integrationDelivery.service';
import { organizationService } from '../services/organization.service';
import * as integrationQueueModule from '../queues/integrationQueue';
import { generateAccessToken } from '../utils/jwt';
import { encryptText } from '../utils/encryption';
import {
  deliverHttpsJsonWithSsrfGuard,
  isBlockedIp,
  sanitizeIntegrationError,
  signWebhookPayload,
  validateAndResolveTargetUrl,
  verifyWebhookSignature,
} from '../utils/webhookSecurity';

jest.mock('../models/Integration', () => {
  const actual = jest.requireActual('../models/Integration');
  return {
    ...actual,
    Integration: {
      find: jest.fn(),
      findOne: jest.fn(),
      countDocuments: jest.fn(),
      create: jest.fn(),
      deleteOne: jest.fn(),
    },
  };
});
jest.mock('../models/DeliveryLog');
jest.mock('../models/User');
jest.mock('../services/organization.service', () => ({
  organizationService: {
    getOrganizationForUser: jest.fn().mockResolvedValue(null),
    getSubscriptionForOrg: jest.fn().mockResolvedValue(null),
  },
}));
jest.mock('../services/email.service', () => ({
  emailService: {
    sendAlertNotification: jest.fn().mockResolvedValue(true),
  },
}));
jest.mock('../queues/integrationQueue', () => ({
  getIntegrationQueue: jest.fn().mockReturnValue({
    add: jest.fn().mockResolvedValue({ id: 'int-del-mock-1' }),
  }),
  isIntegrationQueueAvailable: jest.fn().mockResolvedValue(true),
}));

describe('Step 10: Alert & Webhook Integrations Subsystem', () => {
  const app = createApp();
  const userAId = new Types.ObjectId().toString();
  const userBId = new Types.ObjectId().toString();
  const userAToken = generateAccessToken({ userId: userAId, role: 'user', email: 'alice@example.com' });
  const userBToken = generateAccessToken({ userId: userBId, role: 'user', email: 'bob@example.com' });

  let dnsLookupSpy: jest.SpyInstance;
  let httpsRequestSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    dnsLookupSpy = jest.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as any);
    (integrationQueueModule.isIntegrationQueueAvailable as jest.Mock).mockResolvedValue(true);
    (emailService.sendAlertNotification as jest.Mock).mockResolvedValue(true);
  });

  afterEach(() => {
    dnsLookupSpy?.mockRestore();
    httpsRequestSpy?.mockRestore();
  });

  function mockHttpsRequestBehavior(handler: (opts: any, req: EventEmitter, emitResponse: (statusCode: number, chunks?: Array<string | Buffer>) => void) => void) {
    httpsRequestSpy = jest.spyOn(https, 'request').mockImplementation((opts: any, cb: any) => {
      const req = new EventEmitter() as any;
      req.write = jest.fn();
      req.destroy = jest.fn((err?: Error) => {
        if (err) {
          req.emit('error', err);
        }
      });
      req.end = jest.fn(() => {
        const emitResponse = (statusCode: number, chunks: Array<string | Buffer> = []) => {
          const res = new EventEmitter() as any;
          res.statusCode = statusCode;
          res.destroy = jest.fn();
          cb(res);
          process.nextTick(() => {
            for (const c of chunks) {
              res.emit('data', c);
            }
            res.emit('end');
          });
        };
        process.nextTick(() => handler(opts, req, emitResponse));
      });
      return req;
    });
  }

  describe('1. SSRF Protection & URL Validation', () => {
    it('blocks private, loopback, link-local, metadata IPv4 and IPv6 ranges (including IPv4-mapped IPv6)', () => {
      const blocked = [
        '127.0.0.1',
        '127.255.0.1',
        '10.0.0.1',
        '10.255.255.254',
        '172.16.0.1',
        '172.31.255.255',
        '192.168.0.1',
        '192.168.100.25',
        '169.254.169.254',
        '169.254.0.10',
        '0.0.0.0',
        '::1',
        '::',
        'fc00::1',
        'fd12:3456:789a::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '::ffff:169.254.169.254',
        '::ffff:10.0.0.1',
      ];
      for (const ip of blocked) {
        expect(isBlockedIp(ip)).toBe(true);
      }

      const allowed = ['93.184.216.34', '104.16.132.229', '2606:2800:220:1:248:1893:25c8:1946'];
      for (const ip of allowed) {
        expect(isBlockedIp(ip)).toBe(false);
      }
    });

    it('rejects HTTP URLs, embedded credentials, non-443 ports, and non-hooks.slack.com hosts for Slack', async () => {
      await expect(
        validateAndResolveTargetUrl('http://example.com/hook', 'webhook')
      ).rejects.toThrow(/Only HTTPS URLs/i);

      await expect(
        validateAndResolveTargetUrl('https://user:pass@example.com/hook', 'webhook')
      ).rejects.toThrow(/Embedded credentials/i);

      await expect(
        validateAndResolveTargetUrl('https://example.com:8443/hook', 'webhook')
      ).rejects.toThrow(/Non-standard ports/i);

      await expect(
        validateAndResolveTargetUrl('https://evil.example.com/services/T0/B0/X', 'slack')
      ).rejects.toThrow(/hooks\.slack\.com/i);

      await expect(
        validateAndResolveTargetUrl('https://hooks.slack.com.attacker.com/services/1', 'slack')
      ).rejects.toThrow(/hooks\.slack\.com/i);

      const validSlack = await validateAndResolveTargetUrl(
        'https://hooks.slack.com/services/T000/B000/SECRETTOKEN',
        'slack'
      );
      expect(validSlack.hostname).toBe('hooks.slack.com');
    });

    it('blocks hostnames resolving to cloud metadata or loopback IPs via DNS', async () => {
      dnsLookupSpy.mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }]);
      await expect(
        validateAndResolveTargetUrl('https://rebind.attacker.example/hook', 'webhook')
      ).rejects.toThrow(/blocked private, loopback, link-local, or metadata IP/i);
    });

    it('catches DNS rebinding at socket connect time', async () => {
      mockHttpsRequestBehavior((_opts, req) => {
        const fakeSocket = new EventEmitter() as any;
        fakeSocket.remoteAddress = '127.0.0.1';
        fakeSocket.destroy = jest.fn((err: Error) => req.emit('error', err));
        req.emit('socket', fakeSocket);
      });

      const res = await deliverHttpsJsonWithSsrfGuard({
        rawUrl: 'https://collector.example.com/secret-path-token',
        type: 'webhook',
        rawBody: '{"ok":true}',
        sensitiveValues: ['secret-path-token'],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/Blocked private or metadata IP/i);
      expect(res.error).not.toContain('secret-path-token');
    });

    it('blocks HTTP 3xx redirects without following them', async () => {
      mockHttpsRequestBehavior((_opts, _req, emitResponse) => {
        emitResponse(302);
      });

      const res = await deliverHttpsJsonWithSsrfGuard({
        rawUrl: 'https://collector.example.com/webhook',
        type: 'webhook',
        rawBody: '{"ok":true}',
      });

      expect(res.ok).toBe(false);
      expect(res.httpStatus).toBe(302);
      expect(res.error).toMatch(/redirects \(302\) are blocked/i);
    });

    it('enforces 64 KB response size limit', async () => {
      mockHttpsRequestBehavior((_opts, _req, emitResponse) => {
        emitResponse(200, [Buffer.alloc(INTEGRATION_CONFIG.MAX_RESPONSE_BYTES + 1024, 'a')]);
      });

      const res = await deliverHttpsJsonWithSsrfGuard({
        rawUrl: 'https://collector.example.com/webhook',
        type: 'webhook',
        rawBody: '{"ok":true}',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/64 KB/i);
    });

    it('rejects INTEGRATION_ALLOW_PRIVATE_TARGETS=true in production startup validation', () => {
      const origIsProd = env.IS_PRODUCTION;
      const origFlag = env.INTEGRATION_ALLOW_PRIVATE_TARGETS;
      try {
        (env as any).IS_PRODUCTION = true;
        (env as any).INTEGRATION_ALLOW_PRIVATE_TARGETS = true;
        expect(isAllowPrivateIntegrationTargetsActive()).toBe(false);
        expect(() => validateEnv()).toThrow(
          /INTEGRATION_ALLOW_PRIVATE_TARGETS=true is strictly prohibited in production environment/i
        );
      } finally {
        (env as any).IS_PRODUCTION = origIsProd;
        (env as any).INTEGRATION_ALLOW_PRIVATE_TARGETS = origFlag;
      }
    });
  });

  describe('2. HMAC-SHA256 Signing & Secret Hygiene', () => {
    it('signs and verifies payloads using X-BreachRadar-Signature and X-BreachRadar-Timestamp', () => {
      const secret = 'whsec_test_signing_secret_987654';
      const body = JSON.stringify({ id: 'evt_1', type: 'scan.summary' });
      const nowSec = 1700000000;

      const { timestamp, signature } = signWebhookPayload(secret, body, nowSec);
      expect(signature.startsWith('v1=')).toBe(true);
      expect(verifyWebhookSignature(secret, body, timestamp, signature, 300, nowSec + 30)).toBe(true);
      expect(verifyWebhookSignature(secret, `${body} `, timestamp, signature, 300, nowSec + 30)).toBe(false);
      expect(verifyWebhookSignature('wrong_secret', body, timestamp, signature, 300, nowSec + 30)).toBe(false);
      // Outside 5-minute replay window
      expect(verifyWebhookSignature(secret, body, timestamp, signature, 300, nowSec + 400)).toBe(false);
    });

    it('sanitizes raw webhook URLs and secrets out of error strings', () => {
      const url = 'https://hooks.slack.com/services/T111/B222/SUPERSECRETTOKEN99';
      const sec = 'whsec_top_secret_value_abc';
      const err = new Error(`connect ECONNREFUSED calling ${url} with secret ${sec}`);
      const cleaned = sanitizeIntegrationError(err, [url, sec]);

      expect(cleaned).not.toContain('SUPERSECRETTOKEN99');
      expect(cleaned).not.toContain('whsec_top_secret_value_abc');
      expect(cleaned).not.toContain('hooks.slack.com/services');
    });
  });

  describe('3. Scan Summary Aggregation, Retries, Failing Threshold & Preferences', () => {
    it('enqueues at most ONE summary delivery per enabled integration even for multi-finding baseline scans (masked emails)', async () => {
      const mockQueueAdd = jest.fn().mockResolvedValue({ id: 'job_1' });
      (integrationQueueModule.getIntegrationQueue as jest.Mock).mockReturnValue({ add: mockQueueAdd });

      const intId = new Types.ObjectId();
      (Integration.find as jest.Mock).mockResolvedValue([
        {
          _id: intId,
          owner: new Types.ObjectId(userAId),
          type: 'webhook',
          name: 'SOC Hook',
          enabled: true,
          status: 'active',
        },
      ]);

      const logId = new Types.ObjectId();
      (DeliveryLog.create as jest.Mock).mockResolvedValue({
        _id: logId,
        status: 'queued',
        save: jest.fn(),
      });

      const res = await integrationDeliveryService.enqueueScanSummaryDeliveries({
        userId: userAId,
        scanId: 'scan_abc',
        trigger: 'manual',
        isBaselineRun: true,
        itemsScanned: 5,
        findingsCount: 12,
        affectedTargets: ['alice.employee@example.com', 'bob@example.com'],
        breaches: ['Adobe', 'LinkedIn'],
      });

      expect(res.enqueued).toBe(1);
      expect(mockQueueAdd).toHaveBeenCalledTimes(1);
      const addedJob = mockQueueAdd.mock.calls[0][1];
      expect(addedJob.event.data.isBaselineRun).toBe(true);
      expect(addedJob.event.data.findingsCount).toBe(12);
      expect(addedJob.event.data.affectedTargets).toEqual(['a***e@example.com', 'b***b@example.com']);
    });

    it('keeps DeliveryLog queued during retry attempts and marks failing + notifies ONCE on 5th consecutive exhaustion', async () => {
      const intId = new Types.ObjectId();
      const logId = new Types.ObjectId();

      const mockIntegrationDoc: any = {
        _id: intId,
        owner: new Types.ObjectId(userAId),
        type: 'webhook',
        name: 'SOC Webhook',
        enabled: true,
        status: 'active',
        consecutiveFailures: 4, // This exhaustion triggers 5th consecutive failure
        failureNotifiedAt: null,
        config: {
          webhookUrlEncrypted: encryptText('https://collector.example.com/webhook-secret'),
          signingSecretEncrypted: encryptText('whsec_secret_12345678'),
        },
        save: jest.fn().mockResolvedValue(true),
      };

      const mockLogDoc: any = {
        _id: logId,
        owner: new Types.ObjectId(userAId),
        integration: intId,
        status: 'queued',
        httpStatus: null,
        error: null,
        attempt: 0,
        save: jest.fn().mockResolvedValue(true),
      };

      (Integration.findOne as jest.Mock).mockResolvedValue(mockIntegrationDoc);
      (DeliveryLog.findOne as jest.Mock).mockResolvedValue(mockLogDoc);
      (User.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockResolvedValue({ email: 'owner@example.com', notificationsEnabled: true }),
      });

      mockHttpsRequestBehavior((_opts, _req, emitResponse) => {
        emitResponse(502);
      });

      const event = {
        id: 'evt_1',
        type: 'scan.summary' as const,
        timestamp: new Date().toISOString(),
        data: {
          findingsCount: 1,
          affectedTargets: ['a***@example.com'],
          breaches: ['Adobe'],
          alertsUrl: 'http://localhost:5173/alerts',
          isTest: false,
        },
      };

      // Attempt 1 of 4: retries remaining -> throws to trigger BullMQ backoff, DeliveryLog stays 'queued'
      await expect(
        integrationDeliveryService.executeDeliveryAttempt({
          deliveryLogId: logId.toString(),
          integrationId: intId.toString(),
          ownerId: userAId,
          event,
          attemptNumber: 1,
          maxAttempts: 4,
        })
      ).rejects.toThrow(/HTTP 502/);
      expect(mockLogDoc.status).toBe('queued');
      expect(mockLogDoc.attempt).toBe(1);
      expect(mockIntegrationDoc.status).toBe('active');

      // Attempt 4 of 4 (exhausted): marks log 'failed', marks integration 'failing' on 5th consecutive failure, sends 1 email
      await expect(
        integrationDeliveryService.executeDeliveryAttempt({
          deliveryLogId: logId.toString(),
          integrationId: intId.toString(),
          ownerId: userAId,
          event,
          attemptNumber: 4,
          maxAttempts: 4,
        })
      ).rejects.toThrow(/HTTP 502/);

      expect(mockLogDoc.status).toBe('failed');
      expect(mockLogDoc.httpStatus).toBe(502);
      expect(mockIntegrationDoc.consecutiveFailures).toBe(5);
      expect(mockIntegrationDoc.status).toBe('failing');
      expect(mockIntegrationDoc.failureNotifiedAt).toBeInstanceOf(Date);
      expect(emailService.sendAlertNotification).toHaveBeenCalledTimes(1);

      // Next failure after failureNotifiedAt is set: must NOT notify user a second time
      await expect(
        integrationDeliveryService.executeDeliveryAttempt({
          deliveryLogId: logId.toString(),
          integrationId: intId.toString(),
          ownerId: userAId,
          event,
          attemptNumber: 4,
          maxAttempts: 4,
        })
      ).rejects.toThrow(/HTTP 502/);
      expect(mockIntegrationDoc.consecutiveFailures).toBe(6);
      expect(emailService.sendAlertNotification).toHaveBeenCalledTimes(1);
    });

    it('respects user.notificationsEnabled === false for email integrations', async () => {
      const intId = new Types.ObjectId();
      const logId = new Types.ObjectId();
      const mockIntegrationDoc: any = {
        _id: intId,
        owner: new Types.ObjectId(userAId),
        type: 'email',
        name: 'Account Email',
        enabled: true,
        status: 'active',
        consecutiveFailures: 0,
        save: jest.fn().mockResolvedValue(true),
      };
      const mockLogDoc: any = {
        _id: logId,
        status: 'queued',
        save: jest.fn().mockResolvedValue(true),
      };

      (Integration.findOne as jest.Mock).mockResolvedValue(mockIntegrationDoc);
      (DeliveryLog.findOne as jest.Mock).mockResolvedValue(mockLogDoc);
      (User.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockResolvedValue({ email: 'owner@example.com', notificationsEnabled: false }),
      });

      const outcome = await integrationDeliveryService.executeDeliveryAttempt({
        deliveryLogId: logId.toString(),
        integrationId: intId.toString(),
        ownerId: userAId,
        event: {
          id: 'evt_email',
          type: 'integration.test',
          timestamp: new Date().toISOString(),
          data: {
            findingsCount: 0,
            affectedTargets: [],
            breaches: [],
            alertsUrl: 'http://localhost:5173/alerts',
            isTest: true,
          },
        },
        attemptNumber: 1,
        maxAttempts: 1,
      });

      expect(outcome.ok).toBe(false);
      expect(outcome.status).toBe('failed');
      expect(outcome.error).toMatch(/disabled in account preferences/i);
      expect(emailService.sendAlertNotification).not.toHaveBeenCalled();
    });
  });

  describe('4. REST API Endpoints, Isolation, Quotas & Queue Unavailable State', () => {
    it('creates a webhook integration without returning plaintext URL or secret on list', async () => {
      (Integration.countDocuments as jest.Mock).mockResolvedValue(0);
      const intId = new Types.ObjectId();
      const rawUrl = 'https://collector.example.com/hooks/secret-abc1234';
      const encryptedUrl = encryptText(rawUrl);
      const encryptedSecret = encryptText('whsec_abcd1234efgh5678');

      const savedDoc: any = {
        _id: intId,
        owner: new Types.ObjectId(userAId),
        type: 'webhook',
        name: 'Prod SIEM Hook',
        config: {
          webhookUrlEncrypted: encryptedUrl,
          webhookUrlHint: 'https://collector.example.com/...1234',
          signingSecretEncrypted: encryptedSecret,
          signingSecretHint: '••••5678',
        },
        enabled: true,
        status: 'active',
        lastDeliveryAt: null,
        consecutiveFailures: 0,
        failureNotifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      (Integration.create as jest.Mock).mockResolvedValue(savedDoc);
      (Integration.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue([savedDoc]),
      });

      const createRes = await request(app)
        .post('/api/v1/integrations')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'webhook',
          name: 'Prod SIEM Hook',
          webhookUrl: rawUrl,
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.generatedSecret).toMatch(/^whsec_/);
      expect(createRes.body.data.integration.configHint.maskedUrl).toBe('https://collector.example.com/...1234');
      expect(JSON.stringify(createRes.body.data.integration)).not.toContain('secret-abc1234');

      const listRes = await request(app)
        .get('/api/v1/integrations')
        .set('Authorization', `Bearer ${userAToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.queueAvailable).toBe(true);
      expect(listRes.body.data.maxLimit).toBe(2);
      expect(JSON.stringify(listRes.body)).not.toContain(rawUrl);
      expect(JSON.stringify(listRes.body)).not.toContain('whsec_abcd1234efgh5678');
    });

    it('rejects SSRF webhook creation at validation time with 400', async () => {
      (Integration.countDocuments as jest.Mock).mockResolvedValue(0);

      const res = await request(app)
        .post('/api/v1/integrations')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'webhook',
          name: 'Metadata Attack',
          webhookUrl: 'https://169.254.169.254/latest/meta-data/',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/blocked private, loopback, or metadata/i);
      expect(Integration.create).not.toHaveBeenCalled();
    });

    it('enforces plan integration limits (Free tier max 2)', async () => {
      (Integration.countDocuments as jest.Mock).mockResolvedValue(2);

      const res = await request(app)
        .post('/api/v1/integrations')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          type: 'email',
          name: 'Third Channel',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Integration limit reached/i);
    });

    it('enforces strict per-user ownership isolation across edit, delete, test, and deliveries', async () => {
      const ownedByAId = new Types.ObjectId().toString();
      (Integration.findOne as jest.Mock).mockResolvedValue(null);

      const patchRes = await request(app)
        .patch(`/api/v1/integrations/${ownedByAId}`)
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ name: 'Hijacked' });
      expect(patchRes.status).toBe(404);

      const delRes = await request(app)
        .delete(`/api/v1/integrations/${ownedByAId}`)
        .set('Authorization', `Bearer ${userBToken}`);
      expect(delRes.status).toBe(404);

      const testRes = await request(app)
        .post(`/api/v1/integrations/${ownedByAId}/test`)
        .set('Authorization', `Bearer ${userBToken}`);
      expect(testRes.status).toBe(404);

      const histRes = await request(app)
        .get(`/api/v1/integrations/${ownedByAId}/deliveries`)
        .set('Authorization', `Bearer ${userBToken}`);
      expect(histRes.status).toBe(404);
    });

    it('returns 503 queue-unavailable state on test when Redis is down and records honest failed DeliveryLog', async () => {
      const intId = new Types.ObjectId();
      (Integration.findOne as jest.Mock).mockResolvedValue({
        _id: intId,
        owner: new Types.ObjectId(userAId),
        type: 'slack',
        name: 'Slack SOC',
        enabled: true,
        status: 'active',
      });
      (integrationQueueModule.isIntegrationQueueAvailable as jest.Mock).mockResolvedValue(false);
      (DeliveryLog.create as jest.Mock).mockResolvedValue({ _id: new Types.ObjectId() });

      const res = await request(app)
        .post(`/api/v1/integrations/${intId.toString()}/test`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(503);
      expect(res.body.success).toBe(false);
      expect(res.body.data.queueAvailable).toBe(false);
      expect(res.body.data.status).toBe('failed');
      expect(DeliveryLog.create).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'failed', isTest: true })
      );
    });

    it('reports real HTTP 500 error as status failed on POST /:id/test (never marks failed as sent)', async () => {
      const intId = new Types.ObjectId();
      const logId = new Types.ObjectId();
      const doc: any = {
        _id: intId,
        owner: new Types.ObjectId(userAId),
        type: 'slack',
        name: 'Slack SOC',
        enabled: true,
        status: 'active',
        consecutiveFailures: 0,
        config: {
          webhookUrlEncrypted: encryptText('https://hooks.slack.com/services/T1/B1/TOK'),
        },
        save: jest.fn().mockResolvedValue(true),
      };
      const logDoc: any = {
        _id: logId,
        owner: new Types.ObjectId(userAId),
        integration: intId,
        status: 'queued',
        httpStatus: null,
        error: null,
        attempt: 0,
        save: jest.fn().mockResolvedValue(true),
      };

      (Integration.findOne as jest.Mock).mockResolvedValue(doc);
      (DeliveryLog.create as jest.Mock).mockResolvedValue(logDoc);
      (DeliveryLog.findOne as jest.Mock).mockResolvedValue(logDoc);

      mockHttpsRequestBehavior((_opts, _req, emitResponse) => {
        emitResponse(500);
      });

      const res = await request(app)
        .post(`/api/v1/integrations/${intId.toString()}/test`)
        .set('Authorization', `Bearer ${userAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(false);
      expect(res.body.data.status).toBe('failed');
      expect(res.body.data.httpStatus).toBe(500);
      expect(logDoc.status).toBe('failed');
    });
  });
});
