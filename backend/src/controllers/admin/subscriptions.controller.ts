import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { Subscription } from '../../models/Subscription';
import { SubscriptionPlan } from '../../models/SubscriptionPlan';
import { Organization } from '../../models/Organization';
import { parseListQuery, dateRangeFilter } from '../../utils/listQuery';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';

// ─── List Subscriptions ───────────────────────────────────────────────────────

export async function listSubscriptions(req: Request, res: Response): Promise<void> {
  const query = parseListQuery(req.query);
  const status = req.query.status as string | undefined;
  const billingCycle = req.query.billingCycle as string | undefined;
  const planSlug = req.query.plan as string | undefined;
  const q = query.q?.trim();

  // Build match filters
  const match: Record<string, any> = {
    ...dateRangeFilter(query.from, query.to),
  };

  if (status && status !== 'all') {
    match.status = status;
  }

  if (billingCycle && billingCycle !== 'all') {
    match.billingCycle = billingCycle;
  }

  const pipeline: any[] = [
    { $match: match },
    {
      $lookup: {
        from: 'organizations',
        localField: 'organizationId',
        foreignField: '_id',
        as: 'organization',
      },
    },
    { $unwind: { path: '$organization', preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: 'subscriptionplans',
        localField: 'planId',
        foreignField: '_id',
        as: 'plan',
      },
    },
    { $unwind: { path: '$plan', preserveNullAndEmptyArrays: true } },
  ];

  if (planSlug && planSlug !== 'all') {
    pipeline.push({ $match: { 'plan.slug': planSlug } });
  }

  if (q) {
    const regex = new RegExp(q, 'i');
    pipeline.push({
      $match: {
        $or: [
          { 'organization.name': regex },
          { 'organization.slug': regex },
          { 'plan.name': regex },
        ],
      },
    });
  }

  // Count total matches
  const countPipeline = [...pipeline, { $count: 'total' }];
  const countResult = await Subscription.aggregate(countPipeline).exec();
  const total = countResult[0]?.total || 0;

  // Sorting
  const sortStage: Record<string, 1 | -1> = {};
  if (query.sort) {
    const isDesc = query.sort.startsWith('-') || query.sort.endsWith(':desc');
    const cleanKey = query.sort.replace(/^[-+]/, '').replace(/:asc|:desc$/, '');
    if (cleanKey === 'organization') sortStage['organization.name'] = isDesc ? -1 : 1;
    else if (cleanKey === 'plan') sortStage['plan.name'] = isDesc ? -1 : 1;
    else if (cleanKey === 'amount') sortStage['plan.monthlyPrice'] = isDesc ? -1 : 1;
    else sortStage[cleanKey] = isDesc ? -1 : 1;
  } else {
    sortStage.createdAt = -1;
  }
  pipeline.push({ $sort: sortStage });

  // Pagination
  const skip = (query.page - 1) * query.limit;
  pipeline.push({ $skip: skip }, { $limit: query.limit });

  // Projection / clean object
  pipeline.push({
    $project: {
      id: '$_id',
      _id: 1,
      status: 1,
      billingCycle: 1,
      provider: 1,
      providerCustomerId: 1,
      providerSubscriptionId: 1,
      currentPeriodStart: 1,
      currentPeriodEnd: 1,
      createdAt: 1,
      updatedAt: 1,
      organization: {
        id: '$organization._id',
        name: '$organization.name',
        slug: '$organization.slug',
        status: '$organization.status',
        createdAt: '$organization.createdAt',
      },
      plan: {
        id: '$plan._id',
        name: '$plan.name',
        slug: '$plan.slug',
        monthlyPrice: '$plan.monthlyPrice',
        yearlyPrice: '$plan.yearlyPrice',
        currency: '$plan.currency',
        features: '$plan.features',
        domainLimit: '$plan.domainLimit',
        seatLimit: '$plan.seatLimit',
        scanLimit: '$plan.scanLimit',
        searchLimit: '$plan.searchLimit',
      },
    },
  });

  const data = await Subscription.aggregate(pipeline).exec();

  res.json({
    data,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit) || 1),
    },
  });
}

// ─── Summary / Metrics ────────────────────────────────────────────────────────

export async function getSubscriptionsSummary(_req: Request, res: Response): Promise<void> {
  const [
    totalSubscriptions,
    activeSubscriptions,
    trialSubscriptions,
    canceledSubscriptions,
    pastDueSubscriptions,
    allPlans,
  ] = await Promise.all([
    Subscription.countDocuments(),
    Subscription.countDocuments({ status: 'active' }),
    Subscription.countDocuments({ status: 'trialing' }),
    Subscription.countDocuments({ status: 'canceled' }),
    Subscription.countDocuments({ status: 'past_due' }),
    SubscriptionPlan.find({ isActive: true }).select('name slug monthlyPrice yearlyPrice currency').lean(),
  ]);

  // Reliable MRR calculation based on active subscriptions joined with plan prices
  const mrrAgg = await Subscription.aggregate([
    { $match: { status: 'active' } },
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
      $project: {
        mrr: {
          $cond: [
            { $eq: ['$billingCycle', 'yearly'] },
            { $divide: ['$plan.yearlyPrice', 12] },
            '$plan.monthlyPrice',
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        totalMrr: { $sum: '$mrr' },
      },
    },
  ]);

  const mrr = mrrAgg[0]?.totalMrr ? Math.round(mrrAgg[0].totalMrr * 100) / 100 : 0;

  // Plan distribution for donut/breakdown
  const planDistributionAgg = await Subscription.aggregate([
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
        _id: '$plan.name',
        count: { $sum: 1 },
      },
    },
  ]);

  const planDistribution: Record<string, number> = {};
  for (const item of planDistributionAgg) {
    planDistribution[item._id as string] = item.count as number;
  }

  res.json({
    data: {
      totalSubscriptions,
      activeSubscriptions,
      trialSubscriptions,
      canceledSubscriptions,
      pastDueSubscriptions,
      mrr,
      planDistribution,
      availablePlans: allPlans,
    },
  });
}

// ─── Get Single Subscription Details ──────────────────────────────────────────

export async function getSubscriptionDetails(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid subscription ID format.' } });
    return;
  }

  const subscription = await Subscription.findById(id)
    .populate('organizationId', 'name slug ownerId status createdAt')
    .populate('planId')
    .lean();

  if (!subscription) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Subscription not found.' } });
    return;
  }

  res.json({ data: subscription });
}

// ─── Change Subscription Plan ─────────────────────────────────────────────────

const changePlanSchema = z.object({
  planId: z.string().refine((val) => Types.ObjectId.isValid(val), {
    message: 'Valid plan ID is required',
  }),
  billingCycle: z.enum(['monthly', 'yearly']).optional(),
});

export async function changeSubscriptionPlan(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid subscription ID format.' } });
    return;
  }

  const body = changePlanSchema.parse(req.body);

  const [sub, newPlan] = await Promise.all([
    Subscription.findById(id),
    SubscriptionPlan.findById(body.planId),
  ]);

  if (!sub) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Subscription not found.' } });
    return;
  }

  if (!newPlan) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Target subscription plan not found.' } });
    return;
  }

  const previousPlanId = sub.planId.toString();
  const previousCycle = sub.billingCycle;

  sub.planId = new Types.ObjectId(body.planId);
  if (body.billingCycle) {
    sub.billingCycle = body.billingCycle;
  }
  await sub.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'subscription.plan_changed',
    resource: 'subscription',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: {
      organizationId: sub.organizationId.toString(),
      previousPlanId,
      newPlanId: body.planId,
      previousCycle,
      newCycle: sub.billingCycle,
    },
  });

  const updated = await Subscription.findById(id)
    .populate('organizationId', 'name slug status')
    .populate('planId')
    .lean();

  res.json({ data: updated });
}

// ─── Cancel Subscription ──────────────────────────────────────────────────────

const cancelSubscriptionSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export async function cancelSubscription(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid subscription ID format.' } });
    return;
  }

  const body = cancelSubscriptionSchema.parse(req.body || {});

  const sub = await Subscription.findById(id);
  if (!sub) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Subscription not found.' } });
    return;
  }

  if (sub.status === 'canceled') {
    res.status(400).json({ error: { code: 'ALREADY_CANCELED', message: 'Subscription is already canceled.' } });
    return;
  }

  sub.status = 'canceled';
  await sub.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'subscription.canceled',
    resource: 'subscription',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: {
      organizationId: sub.organizationId.toString(),
      reason: body.reason || 'Admin canceled',
    },
  });

  res.json({ data: sub.toJSON() });
}

// ─── Reactivate Subscription ──────────────────────────────────────────────────

export async function reactivateSubscription(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid subscription ID format.' } });
    return;
  }

  const sub = await Subscription.findById(id);
  if (!sub) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Subscription not found.' } });
    return;
  }

  if (sub.status === 'active') {
    res.status(400).json({ error: { code: 'ALREADY_ACTIVE', message: 'Subscription is already active.' } });
    return;
  }

  sub.status = 'active';
  // If period ended in the past, reset it for 30 days
  if (new Date(sub.currentPeriodEnd).getTime() <= Date.now()) {
    sub.currentPeriodStart = new Date();
    sub.currentPeriodEnd = new Date(Date.now() + (sub.billingCycle === 'yearly' ? 365 : 30) * 24 * 60 * 60 * 1000);
  }
  await sub.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'subscription.reactivated',
    resource: 'subscription',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: {
      organizationId: sub.organizationId.toString(),
    },
  });

  res.json({ data: sub.toJSON() });
}

