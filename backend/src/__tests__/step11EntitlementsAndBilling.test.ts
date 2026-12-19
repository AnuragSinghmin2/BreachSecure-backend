import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken } from '../utils/jwt';
import { env } from '../config/env';
import {
  buildStripeSignatureHeader,
  verifyStripeWebhookSignature,
  billingService,
} from '../services/billing.service';
import { entitlementsService } from '../services/entitlements.service';
import { organizationService } from '../services/organization.service';
import { dashboardService } from '../services/dashboard.service';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { OrganizationMember } from '../models/OrganizationMember';
import { BillingInvoice } from '../models/BillingInvoice';
import { BillingWebhookEvent } from '../models/BillingWebhookEvent';
import { User } from '../models/User';
import { Domain } from '../models/Domain';
import { WatchlistItem } from '../models/WatchlistItem';
import { SearchHistory } from '../models/SearchHistory';
import { Report } from '../models/Report';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { Integration } from '../models/Integration';
import { Scan } from '../models/Scan';

// In-memory state for plans, subscription, members, invoices, webhook events
const orgId = new Types.ObjectId();
const ownerId = new Types.ObjectId();
const memberId = new Types.ObjectId();

interface MockPlan {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  domainLimit: number;
  seatLimit: number;
  scanLimit: number;
  searchLimit: number;
  monitoringLimit: number;
  apiLimit: number;
  reportLimit: number;
  isActive: boolean;
  sortOrder: number;
}

const mockPlans: MockPlan[] = [
  {
    _id: new Types.ObjectId(),
    name: 'Free',
    slug: 'free',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: 'USD',
    domainLimit: 1,
    seatLimit: 1,
    scanLimit: 10,
    searchLimit: 25,
    monitoringLimit: 1,
    apiLimit: 0,
    reportLimit: 2,
    isActive: true,
    sortOrder: 1,
  },
  {
    _id: new Types.ObjectId(),
    name: 'Starter',
    slug: 'starter',
    monthlyPrice: 49,
    yearlyPrice: 470,
    currency: 'USD',
    domainLimit: 5,
    seatLimit: 3,
    scanLimit: 100,
    searchLimit: 250,
    monitoringLimit: 5,
    apiLimit: 500,
    reportLimit: 10,
    isActive: true,
    sortOrder: 2,
  },
  {
    _id: new Types.ObjectId(),
    name: 'Professional',
    slug: 'professional',
    monthlyPrice: 149,
    yearlyPrice: 1430,
    currency: 'USD',
    domainLimit: 20,
    seatLimit: 10,
    scanLimit: 500,
    searchLimit: 1000,
    monitoringLimit: 20,
    apiLimit: 5000,
    reportLimit: 50,
    isActive: true,
    sortOrder: 3,
  },
];

let currentSubscription: any;
let invoicesStore: any[] = [];
let webhookEventsStore: any[] = [];
let membersStore: any[] = [];

jest.mock('../models/AuditLog', () => ({
  AuditLog: { create: jest.fn().mockResolvedValue({}) },
}));

describe('Step 11 — Central Entitlements, Stripe Checkout, and Idempotent Webhooks', () => {
  const app = createApp();
  const ownerToken = generateAccessToken({
    userId: ownerId.toString(),
    email: 'owner@acme.io',
    role: 'user',
  });
  const regularMemberToken = generateAccessToken({
    userId: memberId.toString(),
    email: 'analyst@acme.io',
    role: 'user',
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    invoicesStore = [];
    webhookEventsStore = [];

    const freePlan = mockPlans[0];
    currentSubscription = {
      _id: new Types.ObjectId(),
      organizationId: orgId,
      planId: freePlan._id,
      status: 'active',
      billingCycle: 'monthly',
      provider: 'free_tier',
      cancelAtPeriodEnd: false,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400 * 1000),
      save: jest.fn().mockImplementation(async function (this: any) {
        return this;
      }),
    };

    membersStore = [
      { _id: new Types.ObjectId(), organizationId: orgId, userId: ownerId, role: 'owner', status: 'active' },
      { _id: new Types.ObjectId(), organizationId: orgId, userId: memberId, role: 'analyst', status: 'active' },
    ];

    jest.spyOn(organizationService, 'getOrganizationForUser').mockImplementation(async (uid: string) => {
      const found = membersStore.find((m) => m.userId.toString() === uid && m.status === 'active');
      return found ? ({ _id: orgId, name: 'Acme Security', slug: 'acme-security', ownerId } as any) : null;
    });

    jest.spyOn(organizationService, 'getSubscriptionForOrg').mockImplementation(async () => {
      const plan = mockPlans.find((p) => p._id.equals(currentSubscription.planId)) || mockPlans[0];
      return {
        ...currentSubscription,
        planId: plan,
      };
    });

    jest.spyOn(OrganizationMember, 'findOne').mockImplementation(((query: any) => {
      const doc = membersStore.find(
        (m) =>
          (!query.userId || m.userId.toString() === query.userId.toString()) &&
          (!query.status || m.status === query.status)
      );
      return { exec: jest.fn().mockResolvedValue(doc || null) } as any;
    }) as any);

    jest.spyOn(OrganizationMember, 'find').mockImplementation((() => ({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(membersStore),
      }),
    })) as any);

    jest.spyOn(OrganizationMember, 'countDocuments').mockResolvedValue(2 as any);

    jest.spyOn(SubscriptionPlan, 'findOne').mockImplementation(((query: any) => {
      const found = mockPlans.find(
        (p) => p.slug === query.slug && (query.isActive === undefined || p.isActive === query.isActive)
      );
      return { exec: jest.fn().mockResolvedValue(found || null) } as any;
    }) as any);

    jest.spyOn(SubscriptionPlan, 'findById').mockImplementation(((id: any) => {
      const found = mockPlans.find((p) => p._id.toString() === id.toString());
      return { exec: jest.fn().mockResolvedValue(found || null) } as any;
    }) as any);

    jest.spyOn(Subscription, 'findOne').mockImplementation(((query: any) => {
      const matches =
        (!query.organizationId || currentSubscription.organizationId.toString() === query.organizationId.toString()) &&
        (!query.providerSubscriptionId ||
          currentSubscription.providerSubscriptionId === query.providerSubscriptionId);
      return { exec: jest.fn().mockResolvedValue(matches ? currentSubscription : null) } as any;
    }) as any);

    jest.spyOn(Subscription, 'findOneAndUpdate').mockImplementation(((_q: any, update: any) => {
      Object.assign(currentSubscription, update.$set || {});
      return Promise.resolve(currentSubscription) as any;
    }) as any);

    jest.spyOn(BillingInvoice, 'find').mockImplementation((() => ({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockImplementation(async () => [...invoicesStore].reverse()),
    })) as any);

    jest.spyOn(BillingInvoice, 'findOne').mockImplementation(((query: any) => {
      const doc = invoicesStore.find(
        (inv) =>
          (!query.providerSessionId || inv.providerSessionId === query.providerSessionId) &&
          (!query._id || inv._id.toString() === query._id.toString())
      );
      return { exec: jest.fn().mockResolvedValue(doc || null) } as any;
    }) as any);

    jest.spyOn(BillingInvoice, 'findById').mockImplementation(((id: any) => {
      const doc = invoicesStore.find((inv) => inv._id.toString() === id.toString());
      return { exec: jest.fn().mockResolvedValue(doc || null) } as any;
    }) as any);

    jest.spyOn(BillingInvoice, 'create').mockImplementation(async (data: any) => {
      const row = {
        ...data,
        _id: new Types.ObjectId(),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      invoicesStore.push(row);
      return row as any;
    });

    jest.spyOn(BillingInvoice, 'findOneAndUpdate').mockImplementation((async (query: any, update: any) => {
      const idx = invoicesStore.findIndex(
        (inv) =>
          inv.organizationId.toString() === query.organizationId.toString() &&
          inv.providerSessionId === query.providerSessionId
      );
      if (idx === -1) return null;
      invoicesStore[idx] = { ...invoicesStore[idx], ...(update.$set || {}), updatedAt: new Date() };
      return invoicesStore[idx];
    }) as any);

    jest.spyOn(BillingWebhookEvent, 'findOne').mockImplementation(((query: any) => {
      const hit = webhookEventsStore.find((e) => e.eventId === query.eventId);
      return { exec: jest.fn().mockResolvedValue(hit || null) } as any;
    }) as any);

    jest.spyOn(BillingWebhookEvent, 'create').mockImplementation(async (data: any) => {
      if (webhookEventsStore.some((e) => e.eventId === data.eventId)) {
        const err: any = new Error('E11000 duplicate key');
        err.code = 11000;
        throw err;
      }
      webhookEventsStore.push(data);
      return data as any;
    });

    jest.spyOn(User, 'findById').mockImplementation((() => ({
      exec: jest.fn().mockResolvedValue({ _id: ownerId, email: 'owner@acme.io', name: 'Owner' }),
    })) as any);

    jest.spyOn(dashboardService, 'clearCache').mockResolvedValue();
    jest.spyOn(SearchHistory, 'countDocuments').mockResolvedValue(4 as any);
    jest.spyOn(WatchlistItem, 'countDocuments').mockResolvedValue(1 as any);
    jest.spyOn(Domain, 'countDocuments').mockResolvedValue(1 as any);
    jest.spyOn(Report, 'countDocuments').mockResolvedValue(1 as any);
    jest.spyOn(ApiKey, 'countDocuments').mockResolvedValue(1 as any);
    jest.spyOn(ApiUsageDaily, 'aggregate').mockResolvedValue([{ total: 12 }] as any);
    jest.spyOn(Integration, 'countDocuments').mockResolvedValue(1 as any);
    jest.spyOn(Scan, 'countDocuments').mockResolvedValue(2 as any);
  });

  it('verifies valid Stripe HMAC-SHA256 signatures and rejects tampered payloads or stale timestamps', () => {
    const secret = 'whsec_test_secret_12345';
    const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const now = 1750000000;
    const validSig = buildStripeSignatureHeader(body, secret, now);

    expect(verifyStripeWebhookSignature(body, validSig, secret, now + 10)).toBe(true);
    expect(verifyStripeWebhookSignature(body + ' ', validSig, secret, now + 10)).toBe(false);
    expect(verifyStripeWebhookSignature(body, validSig, 'wrong_secret', now + 10)).toBe(false);
    expect(verifyStripeWebhookSignature(body, validSig, secret, now + 400)).toBe(false);
  });

  it('resolves limits via central entitlementsService and degrades canceled/past_due subscriptions to Free', async () => {
    currentSubscription.planId = mockPlans[2]._id; // Professional
    currentSubscription.status = 'active';
    const pro = await entitlementsService.resolveForUser(ownerId.toString());
    expect(pro.planSlug).toBe('professional');
    expect(pro.limits.searches).toBe(1000);
    expect(pro.limits.teamSeats).toBe(10);

    await expect(entitlementsService.assertWithinLimit(ownerId.toString(), 'domains', 20)).rejects.toMatchObject({
      statusCode: 403,
    });

    currentSubscription.status = 'past_due';
    const pastDue = await entitlementsService.resolveForUser(ownerId.toString());
    expect(pastDue.planSlug).toBe('free');
    expect(pastDue.limits.searches).toBe(25);
    expect(pastDue.limits.domains).toBe(1);
  });

  it('upgrades plan immediately after test-mode checkout + webhook verification and records invoice', async () => {
    // 1. Initiate checkout for Starter ($49/mo)
    const checkoutRes = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ planSlug: 'starter', billingCycle: 'monthly' });

    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.data.mode).toBe('test');
    expect(checkoutRes.body.data.amountCents).toBe(4900);
    const sessionId = checkoutRes.body.data.sessionId;
    expect(sessionId).toMatch(/^cs_test_/);

    // 2. Complete test-mode payment (executes signed Stripe webhook handler)
    const completeRes = await request(app)
      .post('/api/v1/billing/test-mode/complete-checkout')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sessionId });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.entitlements.planSlug).toBe('starter');
    expect(completeRes.body.data.entitlements.limits.searches).toBe(250);
    expect(completeRes.body.data.entitlements.limits.domains).toBe(5);
    expect(completeRes.body.data.entitlements.limits.teamSeats).toBe(3);
    expect(completeRes.body.data.invoice.status).toBe('paid');
    expect(completeRes.body.data.invoice.amountCents).toBe(4900);
    expect(dashboardService.clearCache).toHaveBeenCalled();

    // 3. Re-query entitlements directly and confirm immediate limit update
    const entRes = await request(app)
      .get('/api/v1/billing/entitlements')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(entRes.status).toBe(200);
    expect(entRes.body.data.planSlug).toBe('starter');
    expect(entRes.body.data.limits.reports).toBe(10);
  });

  it('rejects webhooks with invalid signature and processes duplicate event IDs idempotently', async () => {
    const payload = JSON.stringify({
      id: 'evt_idempotent_001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_live_test_999',
          customer: 'cus_999',
          subscription: 'sub_999',
          amount_total: 14900,
          metadata: {
            organizationId: orgId.toString(),
            userId: ownerId.toString(),
            planSlug: 'professional',
            billingCycle: 'monthly',
          },
        },
      },
    });

    // Bad signature rejected
    const badRes = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Stripe-Signature', 't=12345,v1=deadbeef')
      .set('Content-Type', 'application/json')
      .send(payload);
    expect(badRes.status).toBe(400);

    // Valid signature applied once
    const validSig = buildStripeSignatureHeader(payload, env.STRIPE_WEBHOOK_SECRET);
    const firstRes = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Stripe-Signature', validSig)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(firstRes.status).toBe(200);
    expect(firstRes.body.data.idempotentDuplicate).toBeUndefined();
    expect(invoicesStore).toHaveLength(1);
    expect(currentSubscription.planId.toString()).toBe(mockPlans[2]._id.toString());

    // Duplicate delivery returns 200 idempotentDuplicate without extra invoice
    const replayRes = await request(app)
      .post('/api/v1/billing/webhooks/stripe')
      .set('Stripe-Signature', validSig)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.idempotentDuplicate).toBe(true);
    expect(invoicesStore).toHaveLength(1);
  });

  it('prevents non-admin/owner org members from modifying billing plans or canceling subscriptions', async () => {
    const res = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${regularMemberToken}`)
      .send({ planSlug: 'starter', billingCycle: 'monthly' });
    expect(res.status).toBe(403);

    const cancelRes = await request(app)
      .post('/api/v1/billing/cancel')
      .set('Authorization', `Bearer ${regularMemberToken}`)
      .send({ immediate: false });
    expect(cancelRes.status).toBe(403);
  });

  it('cancels subscription immediately and reverts limits back to Free', async () => {
    await billingService.changePlan(ownerId.toString(), 'starter', 'monthly');
    expect((await entitlementsService.resolveForUser(ownerId.toString())).planSlug).toBe('starter');

    const res = await request(app)
      .post('/api/v1/billing/cancel')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ immediate: true });

    expect(res.status).toBe(200);
    expect(res.body.data.entitlements.planSlug).toBe('free');
    expect(res.body.data.entitlements.subscriptionStatus).toBe('canceled');
    expect(res.body.data.entitlements.limits.searches).toBe(25);
  });
});
