import crypto from 'crypto';
import { Types } from 'mongoose';
import {
  BillingCheckoutSessionResponse,
  BillingCycle,
  BillingInvoiceDto,
  BillingSummaryDto,
} from '@breachradar/shared';
import { env, isBillingTestModeActive } from '../config/env';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { OrganizationMember } from '../models/OrganizationMember';
import { BillingInvoice, IBillingInvoiceDocument } from '../models/BillingInvoice';
import { BillingWebhookEvent } from '../models/BillingWebhookEvent';
import { User } from '../models/User';
import { entitlementsService } from './entitlements.service';
import { dashboardService } from './dashboard.service';
import { organizationService } from './organization.service';
import { AppError } from '../middleware/error.middleware';
import { writeAuditSafe } from '../utils/audit';
import { logger } from '../utils/logger';

const WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes replay window

function addPeriod(start: Date, cycle: BillingCycle): Date {
  const end = new Date(start);
  if (cycle === 'yearly') {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1);
  }
  return end;
}

function generateInvoiceNumber(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `INV-${year}-${suffix}`;
}

export function buildStripeSignatureHeader(
  payload: string | Buffer,
  secret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const bodyStr = Buffer.isBuffer(payload) ? payload.toString('utf8') : payload;
  const signedPayload = `${timestampSeconds}.${bodyStr}`;
  const sig = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return `t=${timestampSeconds},v1=${sig}`;
}

export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!signatureHeader || !secret) return false;

  const parts = signatureHeader.split(',').map((s) => s.trim());
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of parts) {
    const [key, value] = part.split('=');
    if (key === 't' && value) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (key === 'v1' && value) {
      signatures.push(value);
    }
  }

  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS) return false;

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${bodyStr}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  return signatures.some((sig) => {
    try {
      const actualBuf = Buffer.from(sig, 'hex');
      if (actualBuf.length !== expectedBuf.length) return false;
      return crypto.timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  });
}

function mapInvoiceDto(doc: IBillingInvoiceDocument): BillingInvoiceDto {
  return {
    id: doc._id.toString(),
    invoiceNumber: doc.invoiceNumber,
    planSlug: doc.planSlug,
    planName: doc.planName,
    billingCycle: doc.billingCycle,
    amountCents: doc.amountCents,
    currency: doc.currency,
    status: doc.status,
    provider: doc.provider,
    providerInvoiceId: doc.providerInvoiceId,
    description: doc.description,
    periodStart: doc.periodStart.toISOString(),
    periodEnd: doc.periodEnd.toISOString(),
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}

export class BillingService {
  private isLiveStripeConfigured(): boolean {
    return Boolean(env.STRIPE_SECRET_KEY && !env.STRIPE_SECRET_KEY.startsWith('sk_test_mock'));
  }

  private getGatewayMode(): { mode: 'live' | 'test'; configured: boolean } {
    if (this.isLiveStripeConfigured()) {
      return {
        mode: env.STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'live' : 'test',
        configured: true,
      };
    }
    return {
      mode: 'test',
      configured: isBillingTestModeActive(),
    };
  }

  private async getBillingActorContext(userId: string) {
    const member = await OrganizationMember.findOne({
      userId: new Types.ObjectId(userId),
      status: 'active',
    }).exec();

    if (!member) {
      throw new AppError(404, 'Organization membership not found.');
    }

    const org = await organizationService.getOrganizationForUser(userId);
    if (!org) {
      throw new AppError(404, 'Organization not found.');
    }

    return { org, member };
  }

  private assertCanManageBilling(role: string) {
    if (role !== 'owner' && role !== 'admin') {
      throw new AppError(403, 'Only organization owners and admins can manage billing and plans.');
    }
  }

  private async invalidateOrgCaches(organizationId: string): Promise<void> {
    const members = await OrganizationMember.find({
      organizationId: new Types.ObjectId(organizationId),
      status: 'active',
    })
      .select('userId')
      .lean();
    await Promise.allSettled(members.map((m) => dashboardService.clearCache(m.userId.toString())));
  }

  async getBillingSummary(userId: string): Promise<BillingSummaryDto> {
    const entitlements = await entitlementsService.getSummaryForUser(userId);
    const gatewayInfo = this.getGatewayMode();

    const invoices = entitlements.organizationId
      ? await BillingInvoice.find({
          organizationId: new Types.ObjectId(entitlements.organizationId),
        })
          .sort({ createdAt: -1 })
          .limit(50)
          .exec()
      : [];

    return {
      entitlements,
      gateway: {
        provider: 'stripe',
        mode: gatewayInfo.mode,
        configured: gatewayInfo.configured,
        webhookSignatureHeader: 'stripe-signature',
      },
      invoices: invoices.map(mapInvoiceDto),
    };
  }

  async createCheckoutSession(
    userId: string,
    planSlug: string,
    billingCycle: BillingCycle,
    ip?: string
  ): Promise<BillingCheckoutSessionResponse> {
    const { org, member } = await this.getBillingActorContext(userId);
    this.assertCanManageBilling(member.role);

    const normalizedSlug = planSlug.trim().toLowerCase();
    const plan = await SubscriptionPlan.findOne({ slug: normalizedSlug, isActive: true }).exec();
    if (!plan) {
      throw new AppError(404, `Subscription plan "${normalizedSlug}" not found.`);
    }

    const unitAmount = billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
    const amountCents = Math.round(unitAmount * 100);
    const now = new Date();
    const periodEnd = addPeriod(now, billingCycle);

    // Free plan or $0 switches immediately without payment gateway checkout
    if (plan.slug === 'free' || amountCents === 0) {
      await this.applyPlanSwitch(org._id.toString(), userId, plan.slug, billingCycle, 'free_tier', {
        amountCents: 0,
        status: 'paid',
        description: `Switched to ${plan.name} plan`,
        ip,
      });
      const sessionId = `free_${crypto.randomBytes(12).toString('hex')}`;
      return {
        sessionId,
        provider: 'stripe',
        mode: this.getGatewayMode().mode,
        checkoutUrl: null,
        planSlug: plan.slug,
        billingCycle,
        amountCents: 0,
        currency: plan.currency || 'USD',
      };
    }

    if (this.isLiveStripeConfigured()) {
      const user = await User.findById(userId).exec();
      const params = new URLSearchParams();
      params.set('mode', 'subscription');
      params.set('success_url', `${env.FRONTEND_URL}/upgrade?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
      params.set('cancel_url', `${env.FRONTEND_URL}/upgrade?checkout=canceled`);
      if (user?.email) params.set('customer_email', user.email);
      params.set('line_items[0][price_data][currency]', (plan.currency || 'USD').toLowerCase());
      params.set('line_items[0][price_data][product_data][name]', `BreachRadar ${plan.name}`);
      params.set('line_items[0][price_data][unit_amount]', String(amountCents));
      params.set(
        'line_items[0][price_data][recurring][interval]',
        billingCycle === 'yearly' ? 'year' : 'month'
      );
      params.set('line_items[0][quantity]', '1');
      params.set('metadata[organizationId]', org._id.toString());
      params.set('metadata[userId]', userId);
      params.set('metadata[planSlug]', plan.slug);
      params.set('metadata[billingCycle]', billingCycle);

      const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const stripeData = (await stripeResp.json()) as any;
      if (!stripeResp.ok) {
        throw new AppError(
          502,
          stripeData?.error?.message || 'Stripe checkout session creation failed.'
        );
      }

      await BillingInvoice.create({
        organizationId: org._id,
        userId: new Types.ObjectId(userId),
        invoiceNumber: generateInvoiceNumber(),
        planId: plan._id,
        planSlug: plan.slug,
        planName: plan.name,
        billingCycle,
        amountCents,
        currency: (plan.currency || 'USD').toUpperCase(),
        status: 'open',
        provider: 'stripe',
        providerSessionId: stripeData.id,
        description: `${plan.name} (${billingCycle}) Checkout`,
        periodStart: now,
        periodEnd,
      });

      return {
        sessionId: stripeData.id,
        provider: 'stripe',
        mode: env.STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'live' : 'test',
        checkoutUrl: stripeData.url || null,
        planSlug: plan.slug,
        billingCycle,
        amountCents,
        currency: (plan.currency || 'USD').toUpperCase(),
      };
    }

    if (!isBillingTestModeActive()) {
      throw new AppError(503, 'Stripe billing gateway is not configured on this server.');
    }

    const sessionId = `cs_test_${crypto.randomBytes(12).toString('hex')}`;
    await BillingInvoice.create({
      organizationId: org._id,
      userId: new Types.ObjectId(userId),
      invoiceNumber: generateInvoiceNumber(),
      planId: plan._id,
      planSlug: plan.slug,
      planName: plan.name,
      billingCycle,
      amountCents,
      currency: (plan.currency || 'USD').toUpperCase(),
      status: 'open',
      provider: 'stripe',
      providerSessionId: sessionId,
      description: `${plan.name} (${billingCycle}) Test-Mode Checkout`,
      periodStart: now,
      periodEnd,
    });

    await writeAuditSafe({
      actor: { id: userId, role: member.role },
      action: 'billing.checkout_initiated',
      resource: 'subscription',
      resourceId: org._id.toString(),
      ip,
      riskLevel: 'low',
      meta: { planSlug: plan.slug, billingCycle, amountCents, sessionId, mode: 'test' },
    });

    return {
      sessionId,
      provider: 'stripe',
      mode: 'test',
      checkoutUrl: null,
      planSlug: plan.slug,
      billingCycle,
      amountCents,
      currency: (plan.currency || 'USD').toUpperCase(),
    };
  }

  /**
   * Completes a test-mode Stripe checkout by emitting and verifying an authentic
   * Stripe `checkout.session.completed` webhook payload through the idempotent pipeline.
   */
  async completeTestModeCheckout(
    userId: string,
    sessionId: string,
    ip?: string
  ): Promise<{ entitlements: any; invoice: BillingInvoiceDto | null }> {
    if (!isBillingTestModeActive()) {
      throw new AppError(403, 'Test-mode payment completion is disabled in production.');
    }

    const { org, member } = await this.getBillingActorContext(userId);
    this.assertCanManageBilling(member.role);

    const openInvoice = await BillingInvoice.findOne({
      organizationId: org._id,
      providerSessionId: sessionId,
    }).exec();

    if (!openInvoice) {
      throw new AppError(404, 'Checkout session not found.');
    }

    const eventId = `evt_test_${sessionId}`;
    const eventPayload = {
      id: eventId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          customer: `cus_test_${org._id.toString().slice(-8)}`,
          subscription: `sub_test_${crypto.randomBytes(6).toString('hex')}`,
          amount_total: openInvoice.amountCents,
          currency: openInvoice.currency.toLowerCase(),
          payment_status: 'paid',
          metadata: {
            organizationId: org._id.toString(),
            userId,
            planSlug: openInvoice.planSlug,
            billingCycle: openInvoice.billingCycle,
          },
        },
      },
    };

    const rawBody = Buffer.from(JSON.stringify(eventPayload), 'utf8');
    const sigHeader = buildStripeSignatureHeader(rawBody, env.STRIPE_WEBHOOK_SECRET);
    await this.handleStripeWebhook(rawBody, sigHeader, ip);

    const [entitlements, updatedInvoice] = await Promise.all([
      entitlementsService.getSummaryForUser(userId),
      BillingInvoice.findById(openInvoice._id).exec(),
    ]);

    return {
      entitlements,
      invoice: updatedInvoice ? mapInvoiceDto(updatedInvoice) : null,
    };
  }

  /**
   * Direct plan switch (upgrade/downgrade). For paid plans, requires live Stripe subscription
   * or non-production test mode; upgrades to paid tiers from Free normally go through checkout
   * unless already on an active paid subscription or in test mode.
   */
  async changePlan(
    userId: string,
    targetPlanSlug: string,
    billingCycle: BillingCycle,
    ip?: string
  ): Promise<{ entitlements: any; invoice: BillingInvoiceDto | null }> {
    const { org, member } = await this.getBillingActorContext(userId);
    this.assertCanManageBilling(member.role);

    const slug = targetPlanSlug.trim().toLowerCase();
    const plan = await SubscriptionPlan.findOne({ slug, isActive: true }).exec();
    if (!plan) {
      throw new AppError(404, `Subscription plan "${slug}" not found.`);
    }

    const amountCents = Math.round((billingCycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice) * 100);
    if (amountCents > 0 && !this.isLiveStripeConfigured() && !isBillingTestModeActive()) {
      throw new AppError(400, 'Please complete Stripe checkout to activate a paid plan.');
    }

    const invoice = await this.applyPlanSwitch(
      org._id.toString(),
      userId,
      plan.slug,
      billingCycle,
      amountCents === 0 ? 'free_tier' : 'stripe',
      {
        amountCents,
        status: 'paid',
        description: `Plan changed to ${plan.name} (${billingCycle})`,
        ip,
      }
    );

    const entitlements = await entitlementsService.getSummaryForUser(userId);
    return {
      entitlements,
      invoice: invoice ? mapInvoiceDto(invoice) : null,
    };
  }

  async cancelSubscription(
    userId: string,
    immediate = false,
    ip?: string
  ): Promise<{ entitlements: any }> {
    const { org, member } = await this.getBillingActorContext(userId);
    this.assertCanManageBilling(member.role);

    const subscription = await Subscription.findOne({ organizationId: org._id }).exec();
    if (!subscription) {
      throw new AppError(404, 'Active subscription not found.');
    }

    if (immediate) {
      const freePlan = await SubscriptionPlan.findOne({ slug: 'free' }).exec();
      if (freePlan) {
        subscription.planId = freePlan._id;
      }
      subscription.status = 'canceled';
      subscription.cancelAtPeriodEnd = false;
      subscription.canceledAt = new Date();
      subscription.provider = 'free_tier';
    } else {
      subscription.cancelAtPeriodEnd = true;
      subscription.canceledAt = new Date();
    }

    await subscription.save();
    await this.invalidateOrgCaches(org._id.toString());

    await writeAuditSafe({
      actor: { id: userId, role: member.role },
      action: immediate ? 'billing.subscription_canceled_immediately' : 'billing.subscription_cancel_scheduled',
      resource: 'subscription',
      resourceId: subscription._id.toString(),
      ip,
      riskLevel: 'medium',
      meta: { organizationId: org._id.toString(), immediate },
    });

    const entitlements = await entitlementsService.getSummaryForUser(userId);
    return { entitlements };
  }

  async reactivateSubscription(userId: string, ip?: string): Promise<{ entitlements: any }> {
    const { org, member } = await this.getBillingActorContext(userId);
    this.assertCanManageBilling(member.role);

    const subscription = await Subscription.findOne({ organizationId: org._id }).exec();
    if (!subscription) {
      throw new AppError(404, 'Subscription not found.');
    }

    subscription.cancelAtPeriodEnd = false;
    subscription.canceledAt = undefined;
    if (subscription.status === 'canceled') {
      subscription.status = 'active';
    }
    await subscription.save();
    await this.invalidateOrgCaches(org._id.toString());

    await writeAuditSafe({
      actor: { id: userId, role: member.role },
      action: 'billing.subscription_reactivated',
      resource: 'subscription',
      resourceId: subscription._id.toString(),
      ip,
      riskLevel: 'low',
      meta: { organizationId: org._id.toString() },
    });

    const entitlements = await entitlementsService.getSummaryForUser(userId);
    return { entitlements };
  }

  async listInvoices(userId: string): Promise<BillingInvoiceDto[]> {
    const { org } = await this.getBillingActorContext(userId);
    const docs = await BillingInvoice.find({ organizationId: org._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .exec();
    return docs.map(mapInvoiceDto);
  }

  async getInvoiceReceipt(
    userId: string,
    invoiceId: string
  ): Promise<{ filename: string; content: string }> {
    if (!Types.ObjectId.isValid(invoiceId)) {
      throw new AppError(400, 'Invalid invoice ID.');
    }
    const { org } = await this.getBillingActorContext(userId);
    const inv = await BillingInvoice.findOne({
      _id: new Types.ObjectId(invoiceId),
      organizationId: org._id,
    }).exec();

    if (!inv) {
      throw new AppError(404, 'Invoice not found.');
    }

    const lines = [
      'BreachRadar Billing Receipt',
      '==========================',
      `Invoice Number : ${inv.invoiceNumber}`,
      `Organization   : ${org.name}`,
      `Plan           : ${inv.planName} (${inv.planSlug})`,
      `Billing Cycle  : ${inv.billingCycle}`,
      `Amount         : $${(inv.amountCents / 100).toFixed(2)} ${inv.currency}`,
      `Status         : ${inv.status.toUpperCase()}`,
      `Provider       : ${inv.provider}`,
      `Period         : ${inv.periodStart.toISOString()} -> ${inv.periodEnd.toISOString()}`,
      `Paid At        : ${inv.paidAt ? inv.paidAt.toISOString() : 'Unpaid'}`,
      `Description    : ${inv.description || 'Subscription charge'}`,
    ];

    return {
      filename: `${inv.invoiceNumber}.txt`,
      content: lines.join('\n') + '\n',
    };
  }

  private async applyPlanSwitch(
    organizationId: string,
    userId: string | undefined,
    planSlug: string,
    billingCycle: BillingCycle,
    provider: string,
    opts: {
      amountCents: number;
      status: 'paid' | 'open' | 'void' | 'failed';
      providerCustomerId?: string;
      providerSubscriptionId?: string;
      providerSessionId?: string;
      providerInvoiceId?: string;
      description?: string;
      ip?: string;
    }
  ): Promise<IBillingInvoiceDocument | null> {
    const plan = await SubscriptionPlan.findOne({ slug: planSlug.toLowerCase() }).exec();
    if (!plan) {
      throw new AppError(404, `Subscription plan "${planSlug}" not found.`);
    }

    const now = new Date();
    const periodEnd = addPeriod(now, billingCycle);
    const orgObjId = new Types.ObjectId(organizationId);

    const subscription = await Subscription.findOneAndUpdate(
      { organizationId: orgObjId },
      {
        $set: {
          planId: plan._id,
          status: 'active',
          billingCycle,
          provider,
          cancelAtPeriodEnd: false,
          canceledAt: undefined,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          ...(opts.providerCustomerId ? { providerCustomerId: opts.providerCustomerId } : {}),
          ...(opts.providerSubscriptionId
            ? { providerSubscriptionId: opts.providerSubscriptionId }
            : {}),
        },
      },
      { upsert: true, new: true }
    );

    let invoice: IBillingInvoiceDocument | null = null;
    if (opts.providerSessionId) {
      invoice = await BillingInvoice.findOneAndUpdate(
        { organizationId: orgObjId, providerSessionId: opts.providerSessionId },
        {
          $set: {
            subscriptionId: subscription._id,
            planId: plan._id,
            planSlug: plan.slug,
            planName: plan.name,
            billingCycle,
            amountCents: opts.amountCents,
            status: opts.status,
            paidAt: opts.status === 'paid' ? now : null,
            providerInvoiceId: opts.providerInvoiceId,
            description: opts.description || `${plan.name} (${billingCycle})`,
            periodStart: now,
            periodEnd,
          },
        },
        { new: true }
      );
    }

    if (!invoice) {
      invoice = await BillingInvoice.create({
        organizationId: orgObjId,
        ...(userId && Types.ObjectId.isValid(userId) ? { userId: new Types.ObjectId(userId) } : {}),
        subscriptionId: subscription._id,
        invoiceNumber: generateInvoiceNumber(),
        planId: plan._id,
        planSlug: plan.slug,
        planName: plan.name,
        billingCycle,
        amountCents: opts.amountCents,
        currency: (plan.currency || 'USD').toUpperCase(),
        status: opts.status,
        provider,
        providerSessionId: opts.providerSessionId,
        providerInvoiceId: opts.providerInvoiceId,
        description: opts.description || `${plan.name} (${billingCycle})`,
        periodStart: now,
        periodEnd,
        paidAt: opts.status === 'paid' ? now : null,
      });
    }

    await this.invalidateOrgCaches(organizationId);

    await writeAuditSafe({
      actor: { id: userId || 'stripe-webhook' },
      action: 'billing.plan_updated',
      resource: 'subscription',
      resourceId: subscription._id.toString(),
      ip: opts.ip,
      riskLevel: 'low',
      meta: {
        organizationId,
        planSlug: plan.slug,
        billingCycle,
        amountCents: opts.amountCents,
      },
    });

    return invoice;
  }

  /**
   * Idempotent Stripe webhook handler with strict HMAC-SHA256 verification.
   */
  async handleStripeWebhook(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
    ip?: string
  ): Promise<{ received: true; idempotentDuplicate?: boolean; eventType: string }> {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
      throw new AppError(500, 'Stripe webhook signing secret is not configured.');
    }

    if (!verifyStripeWebhookSignature(rawBody, signatureHeader, secret)) {
      throw new AppError(400, 'Invalid or expired Stripe webhook signature.');
    }

    let event: any;
    try {
      const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
      event = JSON.parse(text);
    } catch {
      throw new AppError(400, 'Invalid webhook JSON payload.');
    }

    const eventId = String(event?.id || '').trim();
    const eventType = String(event?.type || '').trim();
    if (!eventId || !eventType) {
      throw new AppError(400, 'Webhook payload missing required event id or type.');
    }

    // Deduplicate before processing
    const existing = await BillingWebhookEvent.findOne({ eventId }).exec();
    if (existing) {
      return { received: true, idempotentDuplicate: true, eventType };
    }

    const payloadHash = crypto
      .createHash('sha256')
      .update(Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8'))
      .digest('hex');

    const obj = event?.data?.object || {};
    const orgId = obj?.metadata?.organizationId;

    try {
      await BillingWebhookEvent.create({
        eventId,
        provider: 'stripe',
        eventType,
        ...(orgId && Types.ObjectId.isValid(orgId)
          ? { organizationId: new Types.ObjectId(orgId) }
          : {}),
        payloadHash,
        status: 'processed',
        processedAt: new Date(),
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        return { received: true, idempotentDuplicate: true, eventType };
      }
      throw err;
    }

    if (eventType === 'checkout.session.completed') {
      const metadata = obj.metadata || {};
      const planSlug = String(metadata.planSlug || '').toLowerCase();
      const billingCycle: BillingCycle = metadata.billingCycle === 'yearly' ? 'yearly' : 'monthly';
      if (metadata.organizationId && planSlug) {
        await this.applyPlanSwitch(
          metadata.organizationId,
          metadata.userId,
          planSlug,
          billingCycle,
          'stripe',
          {
            amountCents: Number(obj.amount_total ?? 0),
            status: 'paid',
            providerCustomerId: obj.customer,
            providerSubscriptionId: obj.subscription,
            providerSessionId: obj.id,
            description: `Stripe Checkout (${planSlug} - ${billingCycle})`,
            ip,
          }
        );
      }
    } else if (eventType === 'invoice.paid') {
      const subId = obj.subscription;
      const sub = subId ? await Subscription.findOne({ providerSubscriptionId: subId }).exec() : null;
      if (sub) {
        sub.status = 'active';
        sub.currentPeriodStart = new Date();
        sub.currentPeriodEnd = addPeriod(new Date(), sub.billingCycle);
        await sub.save();

        const plan = await SubscriptionPlan.findById(sub.planId).exec();
        await BillingInvoice.create({
          organizationId: sub.organizationId,
          subscriptionId: sub._id,
          invoiceNumber: generateInvoiceNumber(),
          planId: plan?._id,
          planSlug: plan?.slug || 'starter',
          planName: plan?.name || 'Starter',
          billingCycle: sub.billingCycle,
          amountCents: Number(obj.amount_paid ?? 0),
          currency: String(obj.currency || 'usd').toUpperCase(),
          status: 'paid',
          provider: 'stripe',
          providerInvoiceId: obj.id,
          description: `Stripe Invoice ${obj.id || ''}`.trim(),
          periodStart: sub.currentPeriodStart,
          periodEnd: sub.currentPeriodEnd,
          paidAt: new Date(),
        });
        await this.invalidateOrgCaches(sub.organizationId.toString());
      }
    } else if (eventType === 'invoice.payment_failed') {
      const subId = obj.subscription;
      const sub = subId ? await Subscription.findOne({ providerSubscriptionId: subId }).exec() : null;
      if (sub) {
        sub.status = 'past_due';
        await sub.save();
        await this.invalidateOrgCaches(sub.organizationId.toString());
      }
    } else if (eventType === 'customer.subscription.deleted') {
      const subId = obj.id;
      const sub = subId ? await Subscription.findOne({ providerSubscriptionId: subId }).exec() : null;
      if (sub) {
        const freePlan = await SubscriptionPlan.findOne({ slug: 'free' }).exec();
        if (freePlan) sub.planId = freePlan._id;
        sub.status = 'canceled';
        sub.cancelAtPeriodEnd = false;
        sub.canceledAt = new Date();
        await sub.save();
        await this.invalidateOrgCaches(sub.organizationId.toString());
      }
    } else if (eventType === 'customer.subscription.updated') {
      const subId = obj.id;
      const sub = subId ? await Subscription.findOne({ providerSubscriptionId: subId }).exec() : null;
      if (sub) {
        sub.cancelAtPeriodEnd = Boolean(obj.cancel_at_period_end);
        if (['active', 'canceled', 'past_due', 'trialing'].includes(obj.status)) {
          sub.status = obj.status;
        }
        await sub.save();
        await this.invalidateOrgCaches(sub.organizationId.toString());
      }
    } else {
      logger.info(`[Billing] Ignored unhandled Stripe webhook event type: ${eventType}`);
    }

    return { received: true, eventType };
  }
}

export const billingService = new BillingService();
