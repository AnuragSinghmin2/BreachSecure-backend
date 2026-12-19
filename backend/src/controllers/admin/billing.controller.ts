import { Request, Response } from 'express';
import { z } from 'zod';
import { SubscriptionPlan } from '../../models/SubscriptionPlan';
import { Subscription } from '../../models/Subscription';
import { BillingInvoice } from '../../models/BillingInvoice';
import { env, isBillingTestModeActive } from '../../config/env';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { percentLabel } from '../../utils/listQuery';

let lastGatewayTestAt: Date | null = null;

function buildGatewayStatuses() {
  const stripeConfigured = Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
  const stripeLive = env.STRIPE_SECRET_KEY.startsWith('sk_live_');
  const testModeAllowed = isBillingTestModeActive();

  return [
    {
      id: 'gw-stripe',
      name: 'Stripe',
      badge: 'S',
      badgeColor: '#6366f1',
      subtitle: stripeConfigured
        ? stripeLive
          ? 'Live secret + webhook signature configured'
          : 'Test secret + webhook signature configured'
        : 'Not configured (set STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET)',
      status: stripeConfigured ? 'Active' : 'Inactive',
      mode: stripeLive ? 'Live' : 'Test',
      lastTested: lastGatewayTestAt ? lastGatewayTestAt.toLocaleTimeString('en-US') : 'Never',
    },
    {
      id: 'gw-dev-checkout',
      name: 'Local Dev Billing Simulator',
      badge: 'D',
      badgeColor: '#10b981',
      subtitle: testModeAllowed
        ? `Enabled (${env.NODE_ENV} environment)`
        : 'Disabled (fail-closed outside development/test)',
      status: testModeAllowed ? 'Active' : 'Inactive',
      mode: 'Test',
      lastTested: lastGatewayTestAt ? lastGatewayTestAt.toLocaleTimeString('en-US') : 'Never',
    },
  ];
}

export const getBillingSummary = async (_req: Request, res: Response) => {
  const [
    dbPlans,
    totalSubs,
    activeSubs,
    trialSubs,
    subCountsByPlan,
    mrrAgg,
    paidInvoicesCount,
    failedInvoicesCount,
  ] = await Promise.all([
    SubscriptionPlan.find().sort({ sortOrder: 1, monthlyPrice: 1 }).lean(),
    Subscription.countDocuments(),
    Subscription.countDocuments({ status: 'active' }),
    Subscription.countDocuments({ status: 'trialing' }),
    Subscription.aggregate([{ $group: { _id: '$planId', count: { $sum: 1 } } }]),
    Subscription.aggregate([
      { $match: { status: { $in: ['active', 'trialing'] } } },
      {
        $lookup: {
          from: 'subscriptionplans',
          localField: 'planId',
          foreignField: '_id',
          as: 'plan',
        },
      },
      { $unwind: '$plan' },
      {
        $group: {
          _id: null,
          totalMrr: {
            $sum: {
              $cond: [
                { $eq: ['$billingCycle', 'yearly'] },
                { $divide: ['$plan.yearlyPrice', 12] },
                '$plan.monthlyPrice',
              ],
            },
          },
        },
      },
    ]),
    BillingInvoice.countDocuments({ status: 'paid' }),
    BillingInvoice.countDocuments({ status: 'failed' }),
  ]);

  const planSubMap = new Map<string, number>();
  for (const row of subCountsByPlan) {
    if (row._id) planSubMap.set(String(row._id), Number(row.count || 0));
  }

  const mrr = mrrAgg[0]?.totalMrr ? Math.round(mrrAgg[0].totalMrr * 100) / 100 : 0;
  const arr = Math.round(mrr * 12 * 100) / 100;
  const totalInvoices = paidInvoicesCount + failedInvoicesCount;
  const paymentSuccessRate =
    totalInvoices > 0 ? `${((paidInvoicesCount / totalInvoices) * 100).toFixed(1)}%` : 'N/A';

  const plans = dbPlans.map((p: any) => {
    const subscribers = planSubMap.get(String(p._id)) || 0;
    const isFree = p.monthlyPrice === 0 && p.yearlyPrice === 0;
    return {
      id: String(p._id),
      name: p.name,
      slug: p.slug,
      description: `${p.domainLimit} domains · ${p.seatLimit} seats · ${p.searchLimit} searches`,
      price: p.monthlyPrice,
      yearlyPrice: p.yearlyPrice,
      priceLabel: isFree ? '$0 / Free' : `$${p.monthlyPrice} / month`,
      billingCycle: 'Monthly' as const,
      subscribers,
      subscribersPercentage: percentLabel(subscribers, totalSubs),
      status: p.isActive ? ('Active' as const) : ('Inactive' as const),
      trialPeriodDays: 0,
      isFreePlan: isFree,
      features: Array.isArray(p.features) ? p.features : [],
      limits: {
        domainLimit: p.domainLimit,
        seatLimit: p.seatLimit,
        scanLimit: p.scanLimit,
        searchLimit: p.searchLimit,
        monitoringLimit: p.monitoringLimit,
        apiLimit: p.apiLimit,
        reportLimit: p.reportLimit,
      },
    };
  });

  const kpis = {
    totalPlans: {
      value: dbPlans.filter((p: any) => p.isActive).length,
      label: 'Active Plans',
      change: `${dbPlans.length} total in DB`,
      positive: true,
      period: 'SubscriptionPlan collection',
    },
    activeSubscriptions: {
      value: activeSubs.toLocaleString('en-US'),
      label: 'Active Subscriptions',
      change: `${totalSubs} total org subs`,
      positive: true,
      period: 'Live count',
    },
    monthlyRevenue: {
      value: `$${mrr.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
      label: 'Estimated MRR',
      change: 'From active plans',
      positive: true,
      period: 'Subscription collection',
    },
    annualRevenue: {
      value: `$${arr.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`,
      label: 'Annualized Run Rate',
      change: 'MRR × 12',
      positive: true,
      period: 'Calculated',
    },
    freeTrials: {
      value: trialSubs,
      label: 'Trialing Subscriptions',
      change: 'Status = trialing',
      positive: true,
      period: 'Live count',
    },
    paymentSuccessRate: {
      value: paymentSuccessRate,
      label: 'Invoice Success Rate',
      change: totalInvoices > 0 ? `${paidInvoicesCount}/${totalInvoices} paid` : 'No invoices yet',
      positive: failedInvoicesCount === 0,
      period: 'BillingInvoice collection',
    },
  };

  const uniqueFeatures = Array.from(
    new Set(dbPlans.flatMap((p: any) => (Array.isArray(p.features) ? p.features : [])))
  );

  const planFeatures = uniqueFeatures.map((feat, idx) => ({
    id: `feat-${idx + 1}`,
    name: feat,
    key: feat.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    status: 'Active' as const,
  }));

  const findPlanBySlug = (slug: string) => dbPlans.find((p: any) => p.slug === slug);
  const planComparison = [
    'domainLimit',
    'seatLimit',
    'searchLimit',
    'scanLimit',
    'monitoringLimit',
    'apiLimit',
    'reportLimit',
  ].map((metric) => ({
    feature: metric.replace('Limit', ' Limit').replace(/^./, (c) => c.toUpperCase()),
    free: String((findPlanBySlug('free') as any)?.[metric] ?? '-'),
    basic: String((findPlanBySlug('starter') as any)?.[metric] ?? '-'),
    pro: String((findPlanBySlug('pro') as any)?.[metric] ?? '-'),
    business: String((findPlanBySlug('pro') as any)?.[metric] ?? '-'),
    enterprise: String((findPlanBySlug('enterprise') as any)?.[metric] ?? '-'),
  }));

  return res.json({
    kpis,
    plans,
    paymentGateways: buildGatewayStatuses(),
    planFeatures,
    planComparison,
  });
};

const createOrUpdatePlanSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9_-]+$/i, 'Slug must be alphanumeric with hyphens/underscores'),
  price: z.coerce.number().min(0).max(100000),
  yearlyPrice: z.coerce.number().min(0).max(1000000).optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
  features: z.array(z.string().trim().max(120)).optional(),
  domainLimit: z.coerce.number().int().min(0).optional(),
  seatLimit: z.coerce.number().int().min(1).optional(),
  scanLimit: z.coerce.number().int().min(0).optional(),
  searchLimit: z.coerce.number().int().min(0).optional(),
  monitoringLimit: z.coerce.number().int().min(0).optional(),
  apiLimit: z.coerce.number().int().min(0).optional(),
  reportLimit: z.coerce.number().int().min(0).optional(),
});

export const createOrUpdatePlan = async (req: Request, res: Response) => {
  const body = createOrUpdatePlanSchema.parse(req.body || {});
  const slug = body.slug.toLowerCase();

  const existing = await SubscriptionPlan.findOne({
    $or: [...(body.id ? [{ _id: body.id }] : []), { slug }],
  });

  const payload = {
    name: body.name,
    slug,
    monthlyPrice: body.price,
    yearlyPrice: body.yearlyPrice ?? Math.round(body.price * 10 * 100) / 100,
    isActive: body.status ? body.status === 'Active' : true,
    ...(body.features !== undefined ? { features: body.features } : {}),
    ...(body.domainLimit !== undefined ? { domainLimit: body.domainLimit } : {}),
    ...(body.seatLimit !== undefined ? { seatLimit: body.seatLimit } : {}),
    ...(body.scanLimit !== undefined ? { scanLimit: body.scanLimit } : {}),
    ...(body.searchLimit !== undefined ? { searchLimit: body.searchLimit } : {}),
    ...(body.monitoringLimit !== undefined ? { monitoringLimit: body.monitoringLimit } : {}),
    ...(body.apiLimit !== undefined ? { apiLimit: body.apiLimit } : {}),
    ...(body.reportLimit !== undefined ? { reportLimit: body.reportLimit } : {}),
  };

  let saved;
  if (existing) {
    saved = await SubscriptionPlan.findByIdAndUpdate(existing._id, { $set: payload }, { new: true });
  } else {
    saved = await SubscriptionPlan.create(payload);
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: existing ? 'billing.plan_updated' : 'billing.plan_created',
    resource: 'subscription_plan',
    resourceId: String(saved?._id),
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { name: body.name, slug, monthlyPrice: body.price },
  });

  return res.json({
    message: existing ? 'Plan updated in database' : 'Plan created in database',
    plan: saved,
  });
};

export const testPaymentGateways = async (req: Request, res: Response) => {
  lastGatewayTestAt = new Date();
  const gateways = buildGatewayStatuses();
  const activeCount = gateways.filter((g) => g.status === 'Active').length;

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'billing.gateways_checked',
    resource: 'payment_gateway',
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { activeCount, gateways: gateways.map((g) => ({ id: g.id, status: g.status, mode: g.mode })) },
  });

  return res.json({
    message:
      activeCount > 0
        ? `Verified ${activeCount} active billing gateway configuration(s).`
        : 'No payment gateways are currently configured.',
    paymentGateways: gateways,
  });
};
