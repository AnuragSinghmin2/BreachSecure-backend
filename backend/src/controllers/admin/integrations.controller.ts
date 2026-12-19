import { Request, Response } from 'express';
import { Integration, buildIntegrationConfigHint } from '../../models/Integration';
import { DeliveryLog } from '../../models/DeliveryLog';
import { formatRelativeTime, parseRangeStart, percentLabel } from '../../utils/listQuery';
import { maskEmail } from '../../utils/adminMasking';

const TYPE_META: Record<string, { label: string; badge: string; color: string; category: string }> = {
  webhook: { label: 'Outbound Webhook', badge: 'W', color: '#3b82f6', category: 'Webhook Alerts' },
  slack: { label: 'Slack Incoming Webhook', badge: 'S', color: '#8b5cf6', category: 'Communication' },
  email: { label: 'Email Notification', badge: 'E', color: '#10b981', category: 'Email Alerts' },
};

export async function getIntegrationsSummary(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '30d';
  const startDate = parseRangeStart(range);

  const [
    totalIntegrations,
    enabledIntegrations,
    activeIntegrations,
    failingIntegrations,
    disabledIntegrations,
    integrationsRaw,
    totalDeliveries,
    sentDeliveries,
    failedDeliveries,
    recentLogsRaw,
    byTypeAgg,
    deliveryCountByIntegration,
  ] = await Promise.all([
    Integration.countDocuments(),
    Integration.countDocuments({ enabled: true }),
    Integration.countDocuments({ status: 'active', enabled: true }),
    Integration.countDocuments({ status: 'failing', enabled: true }),
    Integration.countDocuments({ $or: [{ enabled: false }, { status: 'disabled' }] }),
    Integration.find()
      .sort({ updatedAt: -1 })
      .limit(50)
      .populate('owner', 'name email')
      .lean(),
    DeliveryLog.countDocuments({ createdAt: { $gte: startDate } }),
    DeliveryLog.countDocuments({ status: 'sent', createdAt: { $gte: startDate } }),
    DeliveryLog.countDocuments({ status: 'failed', createdAt: { $gte: startDate } }),
    DeliveryLog.find({ createdAt: { $gte: startDate } })
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('integration', 'name type')
      .lean(),
    Integration.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
    DeliveryLog.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$integration', total: { $sum: 1 }, sent: { $sum: { $cond: [{ $eq: ['$status', 'sent'] }, 1, 0] } } } },
    ]),
  ]);

  const deliveryMap = new Map<string, { total: number; sent: number }>();
  for (const row of deliveryCountByIntegration) {
    deliveryMap.set(String(row._id), { total: Number(row.total || 0), sent: Number(row.sent || 0) });
  }

  const lastSyncNote =
    totalDeliveries === 0
      ? 'No deliveries recorded yet'
      : failedDeliveries > 0
      ? `${failedDeliveries} failed delivery log(s) in range`
      : 'All recent deliveries succeeded';

  const kpis = {
    totalIntegrations: { value: totalIntegrations, change: `${disabledIntegrations} disabled`, period: 'All workspaces' },
    activeIntegrations: { value: enabledIntegrations, change: percentLabel(enabledIntegrations, totalIntegrations), period: 'Enabled' },
    dataSources: { value: byTypeAgg.length, change: 'Webhook, Slack, Email', period: 'Channel types' },
    eventsIngested: { value: sentDeliveries.toLocaleString('en-US'), change: `${totalDeliveries} attempts`, period: `Last ${range}` },
    failedIntegrations: { value: failingIntegrations + failedDeliveries, change: `${failingIntegrations} failing`, period: `Last ${range}` },
    lastSyncStatus: {
      value: failingIntegrations > 0 ? 'Failing' : failedDeliveries > sentDeliveries ? 'Attention' : 'Active',
      note: lastSyncNote,
    },
  };

  // Time series from real DeliveryLog entries
  const dayMap = new Map<string, { active: number; errors: number; dataIngested: number }>();
  for (const log of recentLogsRaw) {
    const label = new Date(log.createdAt).toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      timeZone: 'UTC',
    });
    const row = dayMap.get(label) || { active: 0, errors: 0, dataIngested: 0 };
    row.dataIngested += 1;
    if (log.status === 'sent') row.active += 1;
    else if (log.status === 'failed') row.errors += 1;
    dayMap.set(label, row);
  }
  const integrationsOverview = Array.from(dayMap.entries())
    .reverse()
    .map(([date, vals]) => ({ date, ...vals }));

  const integrationsByCategory = byTypeAgg.map((t: any) => {
    const meta = TYPE_META[t._id] || { label: String(t._id), color: '#64748b' };
    const value = Number(t.count || 0);
    return {
      name: meta.category || meta.label,
      value,
      percent: percentLabel(value, totalIntegrations),
      color: meta.color,
    };
  });

  const integrationHealth = [
    { name: 'Active', value: activeIntegrations, percent: percentLabel(activeIntegrations, totalIntegrations), color: '#10b981' },
    { name: 'Failing', value: failingIntegrations, percent: percentLabel(failingIntegrations, totalIntegrations), color: '#f59e0b' },
    { name: 'Disabled', value: disabledIntegrations, percent: percentLabel(disabledIntegrations, totalIntegrations), color: '#64748b' },
  ];

  // Return strictly masked config hints, never plaintext secrets or URLs
  const integrationsList = integrationsRaw.map((item: any) => {
    const meta = TYPE_META[item.type] || { label: item.type, badge: 'I', color: '#64748b', category: 'Channel' };
    const deliv = deliveryMap.get(String(item._id)) || { total: 0, sent: 0 };
    const hint = buildIntegrationConfigHint(item.config);
    const derivedStatus = !item.enabled || item.status === 'disabled' ? 'disabled' : item.status === 'failing' ? 'failing' : 'active';
    return {
      id: String(item._id),
      name: item.name,
      ownerEmail: item.owner?.email ? maskEmail(item.owner.email) : undefined,
      maskedTarget: hint.maskedUrl || hint.maskedEmail || undefined,
      badge: meta.badge,
      badgeColor: meta.color,
      category: meta.category,
      type: item.type.toUpperCase(),
      status: derivedStatus,
      lastSync: item.lastDeliveryAt ? formatRelativeTime(item.lastDeliveryAt) : 'Never delivered',
      dataIngested: `${deliv.sent} sent / ${deliv.total} total`,
    };
  });

  const recentActivity = recentLogsRaw.slice(0, 10).map((log: any) => {
    const typeKey = log.integration?.type || 'webhook';
    const meta = TYPE_META[typeKey] || { badge: 'I', color: '#3b82f6' };
    return {
      id: String(log._id),
      name: `${log.integration?.name || 'Integration'} (${log.eventType})`,
      subtitle: log.status === 'sent' ? `Delivered (HTTP ${log.httpStatus || 200})` : log.error || `Status: ${log.status}`,
      badge: meta.badge,
      badgeColor: meta.color,
      timeAgo: formatRelativeTime(log.createdAt),
    };
  });

  const typeDelivTotals = new Map<string, number>();
  for (const log of recentLogsRaw as any[]) {
    const typeKey = String(log.integration?.type || 'webhook');
    typeDelivTotals.set(typeKey, (typeDelivTotals.get(typeKey) || 0) + 1);
  }
  const maxTypeDeliv = Math.max(1, ...Array.from(typeDelivTotals.values()));
  const topDataSources = byTypeAgg.map((row: any) => {
    const typeKey = String(row._id);
    const meta = TYPE_META[typeKey] || { label: typeKey, badge: 'I', color: '#64748b' };
    const delivCount = typeDelivTotals.get(typeKey) || 0;
    return {
      name: meta.label,
      badge: meta.badge,
      badgeColor: meta.color,
      count: `${row.count} configured (${delivCount} events)`,
      percent: percentLabel(delivCount, Math.max(1, totalDeliveries)),
      pct: Math.round((delivCount / maxTypeDeliv) * 100),
    };
  });

  res.json({
    data: {
      range,
      kpis,
      integrationsOverview,
      integrationsByCategory,
      integrationHealth,
      integrationsList,
      recentActivity,
      topDataSources,
    },
  });
}
