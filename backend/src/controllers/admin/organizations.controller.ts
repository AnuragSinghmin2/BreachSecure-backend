import { Request, Response } from 'express';
import { FilterQuery } from 'mongoose';
import { Organization, IOrganizationDocument } from '../../models/Organization';
import { OrganizationMember } from '../../models/OrganizationMember';
import { Subscription } from '../../models/Subscription';
import { User } from '../../models/User';
import { Scan } from '../../models/Scan';
import { Alert } from '../../models/Alert';
import { parseListQuery, listDocuments, dateRangeFilter, escapeRegex } from '../../utils/listQuery';

export async function listOrganizations(req: Request, res: Response): Promise<void> {
  const query = parseListQuery(req.query);
  const filter: FilterQuery<IOrganizationDocument> = {
    ...dateRangeFilter(query.from, query.to),
  };

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: regex }, { slug: regex }];
  }

  const result = await listDocuments(Organization, filter, query);
  const monthStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const enrichedData = await Promise.all(
    result.data.map(async (org: any) => {
      const orgId = org._id || org.id;
      const [members, sub] = await Promise.all([
        OrganizationMember.find({ organizationId: orgId }).select('userId').lean(),
        Subscription.findOne({ organizationId: orgId }).populate('planId').lean(),
      ]);

      const memberUserIds = members.map((m: any) => m.userId).filter(Boolean);
      const ownerIds = memberUserIds.length > 0 ? memberUserIds : org.ownerId ? [org.ownerId] : [];

      let scansThisMonth = 0;
      let unresolvedAlerts = 0;

      if (ownerIds.length > 0) {
        [scansThisMonth, unresolvedAlerts] = await Promise.all([
          Scan.countDocuments({ owner: { $in: ownerIds }, createdAt: { $gte: monthStart } }),
          Alert.countDocuments({ owner: { $in: ownerIds }, status: { $ne: 'resolved' } }),
        ]);
      }

      const planName = (sub?.planId as any)?.name || 'Free';
      // Deterministic security score based on unresolved alerts for organization members (100 when clean)
      const securityScore = Math.max(0, Math.min(100, 100 - unresolvedAlerts * 10));

      return {
        ...org,
        usersCount: members.length || 1,
        plan: planName,
        securityScore,
        scansThisMonth,
        unresolvedAlerts,
      };
    })
  );

  res.json({
    data: enrichedData,
    meta: result.meta,
  });
}

export async function getOrganizationsSummary(_req: Request, res: Response): Promise<void> {
  const monthStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [totalOrganizations, activeOrganizations, totalUsers, totalScansMonth, openThreats] =
    await Promise.all([
      Organization.countDocuments(),
      Organization.countDocuments({ status: 'active' }),
      User.countDocuments(),
      Scan.countDocuments({ createdAt: { $gte: monthStart } }),
      Alert.countDocuments({ status: { $ne: 'resolved' } }),
    ]);

  const avgAlertsPerOrg = totalOrganizations > 0 ? openThreats / totalOrganizations : 0;
  const avgSecurityScore =
    totalOrganizations > 0 ? Math.max(0, Math.round((100 - avgAlertsPerOrg * 10) * 10) / 10) : 100;

  res.json({
    data: {
      totalOrganizations,
      activeOrganizations,
      totalUsers,
      totalScansMonth,
      openThreats,
      avgSecurityScore,
    },
  });
}
