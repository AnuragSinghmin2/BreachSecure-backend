import { Request, Response } from 'express';
import { User } from '../../models/User';
import { Organization } from '../../models/Organization';
import { Subscription } from '../../models/Subscription';
import { BillingInvoice } from '../../models/BillingInvoice';
import { Scan } from '../../models/Scan';
import { Alert } from '../../models/Alert';
import { IntelFinding } from '../../models/IntelFinding';
import { WatchlistItem } from '../../models/WatchlistItem';
import { BreachCatalog } from '../../models/BreachCatalog';
import { SupportTicket } from '../../models/SupportTicket';
import { parseRangeStart } from '../../utils/listQuery';

export async function getOverview(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '30d';
  const startDate = parseRangeStart(range);

  const [
    totalUsers,
    activeUsers,
    activeOrgs,
    scansInRange,
    alertsInRange,
    intelInRange,
    openAlerts,
    activeMonitors,
    catalogCount,
    openTickets,
    paidInvoiceAgg,
    mrrAgg,
    recentAlertDocs,
    recentIntelDocs,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    Organization.countDocuments({ status: 'active' }),
    Scan.countDocuments({ createdAt: { $gte: startDate } }),
    Alert.countDocuments({ createdAt: { $gte: startDate } }),
    IntelFinding.countDocuments({ createdAt: { $gte: startDate } }),
    Alert.countDocuments({ status: { $ne: 'resolved' } }),
    WatchlistItem.countDocuments({ status: 'active' }),
    BreachCatalog.countDocuments(),
    SupportTicket.countDocuments({ status: { $ne: 'Resolved' } }),
    BillingInvoice.aggregate([
      { $match: { status: 'paid', createdAt: { $gte: startDate } } },
      { $group: { _id: null, totalCents: { $sum: '$amountCents' } } },
    ]),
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
    Alert.find()
      .sort({ createdAt: -1 })
      .limit(8)
      .populate('watchlistItem', 'maskedValue type')
      .lean(),
    IntelFinding.find().sort({ detectedAt: -1 }).limit(5).lean(),
  ]);

  const paidRevenueUsd = paidInvoiceAgg[0]?.totalCents
    ? Math.round(paidInvoiceAgg[0].totalCents) / 100
    : 0;
  const activeMrrUsd = mrrAgg[0]?.totalMrr ? Math.round(mrrAgg[0].totalMrr * 100) / 100 : 0;
  const revenueThisMonth = paidRevenueUsd > 0 ? paidRevenueUsd : activeMrrUsd;
  const uptimeSeconds = Math.floor(process.uptime());

  const topOrgs = await Organization.aggregate([
    {
      $lookup: {
        from: 'organizationmembers',
        localField: '_id',
        foreignField: 'organizationId',
        as: 'members',
      },
    },
    { $addFields: { userCount: { $size: '$members' } } },
    { $project: { name: 1, plan: 1, status: 1, userCount: 1 } },
    { $sort: { userCount: -1 } },
    { $limit: 5 },
  ]);

  const recentThreats = [
    ...recentAlertDocs.map((a: any) => ({
      id: String(a._id),
      title: a.breachName,
      target: a.watchlistItem?.maskedValue || 'Watchlist target',
      type: a.watchlistItem?.type || 'exposure',
      severity: String(a.severity || 'Medium').toLowerCase(),
      status: a.status,
      detectedAt: a.createdAt,
    })),
    ...recentIntelDocs.map((f: any) => ({
      id: String(f._id),
      title: f.title,
      target: f.matchedWatchTargetMasked || 'Watchlist target',
      type: f.category || 'osint',
      severity: String(f.severity || 'Medium').toLowerCase(),
      status: f.status,
      detectedAt: f.detectedAt || f.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
    .slice(0, 10);

  res.json({
    data: {
      kpis: {
        totalUsers,
        activeUsers,
        activeOrganizations: activeOrgs,
        scansThisMonth: scansInRange,
        threatsDetected: alertsInRange + intelInRange,
        openAlerts,
        activeMonitors,
        catalogCount,
        openTickets,
        revenueThisMonth,
        activeMrrUsd,
        systemUptime: uptimeSeconds,
      },
      recentThreats,
      topOrganizations: topOrgs,
    },
  });
}
