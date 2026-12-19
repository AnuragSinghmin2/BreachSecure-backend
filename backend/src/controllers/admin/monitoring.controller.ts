import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { MonitoringAlert } from '../../models/MonitoringAlert';
import { Alert } from '../../models/Alert';
import { WatchlistItem } from '../../models/WatchlistItem';
import { Scan } from '../../models/Scan';
import { IntelFinding } from '../../models/IntelFinding';
import { BreachCatalog } from '../../models/BreachCatalog';
import { Report } from '../../models/Report';
import { DeliveryLog } from '../../models/DeliveryLog';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { maskEmail, formatMaskedWatchlistTarget } from '../../utils/adminMasking';
import {
  escapeRegex,
  formatBytes,
  formatRelativeTime,
  parseRangeStart,
  percentLabel,
} from '../../utils/listQuery';

const SEV_COLORS: Record<string, string> = {
  Critical: '#ef4444',
  High: '#f97316',
  Medium: '#eab308',
  Low: '#3b82f6',
  Informational: '#10b981',
};

function formatDateBucketLabel(d: Date, is24h: boolean): string {
  if (is24h) {
    return `${String(d.getUTCHours()).padStart(2, '0')}:00`;
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' });
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSeconds = Math.round(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
  }
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

// ─── Monitoring Dashboard Controller ──────────────────────────────────────────

export async function getMonitoringSummary(req: Request, res: Response): Promise<void> {
  const timeRange = (req.query.range as string) || '24h';
  const startDate = parseRangeStart(timeRange);
  const is24h = timeRange === '24h' || timeRange === '1d';

  const [
    activeMonitors,
    pausedMonitors,
    errorMonitors,
    alertsInWindow,
    resolvedAlerts,
    criticalAlerts,
    falsePositives,
    recentAlertDocs,
    recentScanDocs,
    intelInWindow,
    monitorTypeCounts,
    severityAgg,
    topTargetsAgg,
    topBreachAgg,
  ] = await Promise.all([
    WatchlistItem.countDocuments({ status: 'active' }),
    WatchlistItem.countDocuments({ status: 'paused' }),
    WatchlistItem.countDocuments({ scanState: 'scan_failed' }),
    Alert.countDocuments({ createdAt: { $gte: startDate } }),
    Alert.countDocuments({ status: 'resolved', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ severity: 'Critical', createdAt: { $gte: startDate } }),
    MonitoringAlert.countDocuments({ status: 'false_positive' }),
    Alert.find({ createdAt: { $gte: startDate } })
      .sort({ createdAt: -1 })
      .limit(200)
      .select('severity status createdAt updatedAt breachName')
      .lean(),
    Scan.find({ createdAt: { $gte: startDate }, finishedAt: { $ne: null } })
      .select('startedAt finishedAt')
      .lean(),
    IntelFinding.countDocuments({ createdAt: { $gte: startDate } }),
    WatchlistItem.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } },
    ]),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$watchlistItem', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'watchlistitems',
          localField: '_id',
          foreignField: '_id',
          as: 'item',
        },
      },
      { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
    ]),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$breachName', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
  ]);

  // Average scan duration / resolution window for MTTR
  let mttrMs = 0;
  const resolvedWithTimes = recentAlertDocs.filter((a: any) => a.status === 'resolved' && a.updatedAt && a.createdAt);
  if (resolvedWithTimes.length > 0) {
    const sumMs = resolvedWithTimes.reduce(
      (acc: number, a: any) => acc + Math.max(0, new Date(a.updatedAt).getTime() - new Date(a.createdAt).getTime()),
      0
    );
    mttrMs = sumMs / resolvedWithTimes.length;
  } else if (recentScanDocs.length > 0) {
    const sumMs = recentScanDocs.reduce(
      (acc: number, s: any) => acc + Math.max(0, new Date(s.finishedAt).getTime() - new Date(s.startedAt).getTime()),
      0
    );
    mttrMs = sumMs / recentScanDocs.length;
  }

  const totalEventsCount = alertsInWindow + intelInWindow;
  const kpis = {
    activeMonitors: { value: activeMonitors, change: `${pausedMonitors} paused`, period: `Last ${timeRange}` },
    eventsDetected: { value: totalEventsCount.toLocaleString('en-US'), change: `${intelInWindow} OSINT`, period: `Last ${timeRange}` },
    criticalEvents: { value: criticalAlerts, change: `Across watchlist`, period: `Last ${timeRange}` },
    resolvedEvents: { value: resolvedAlerts.toLocaleString('en-US'), change: percentLabel(resolvedAlerts, alertsInWindow), period: `Last ${timeRange}` },
    falsePositives: { value: falsePositives, change: 'Marked false positive', period: 'All time' },
    mttr: { value: mttrMs > 0 ? formatDurationMs(mttrMs) : 'N/A', change: resolvedWithTimes.length > 0 ? 'Avg resolution' : 'Avg scan duration', period: `Last ${timeRange}` },
  };

  // Time-series buckets from real Alert docs
  const bucketMap = new Map<string, { totalEvents: number; criticalEvents: number; resolvedEvents: number }>();
  for (const a of recentAlertDocs) {
    const label = formatDateBucketLabel(new Date(a.createdAt), is24h);
    const entry = bucketMap.get(label) || { totalEvents: 0, criticalEvents: 0, resolvedEvents: 0 };
    entry.totalEvents += 1;
    if (a.severity === 'Critical') entry.criticalEvents += 1;
    if (a.status === 'resolved') entry.resolvedEvents += 1;
    bucketMap.set(label, entry);
  }
  const eventsOverTime = Array.from(bucketMap.entries())
    .reverse()
    .map(([time, counts]) => ({ time, ...counts }));

  // Severity distribution
  const sevMap = new Map<string, number>();
  for (const row of severityAgg) {
    sevMap.set(String(row._id), Number(row.count));
  }
  const sevTotal = Array.from(sevMap.values()).reduce((a, b) => a + b, 0);
  const eventsBySeverity = ['Critical', 'High', 'Medium', 'Low'].map((name) => {
    const value = sevMap.get(name) || 0;
    return {
      name,
      value,
      percent: percentLabel(value, sevTotal),
      color: SEV_COLORS[name] || '#64748b',
    };
  });

  // Top affected watchlist targets (masked!)
  const maxTargetEvents = Math.max(1, ...topTargetsAgg.map((t: any) => Number(t.count || 0)));
  const targetColors = ['#06b6d4', '#3b82f6', '#8b5cf6', '#6366f1', '#a855f7'];
  const topAssets = topTargetsAgg.map((t: any, idx: number) => ({
    name: formatMaskedWatchlistTarget(t.item || { _id: t._id }),
    events: Number(t.count || 0),
    max: maxTargetEvents,
    color: targetColors[idx % targetColors.length],
  }));

  // Monitor source distribution from WatchlistItem types
  const totalMonItems = monitorTypeCounts.reduce((acc: number, row: any) => acc + Number(row.count || 0), 0);
  const typeColors: Record<string, string> = { email: '#3b82f6', domain: '#06b6d4', keyword: '#8b5cf6' };
  const eventsBySource = monitorTypeCounts.map((row: any) => {
    const label = row._id === 'email' ? 'Email Monitors' : row._id === 'domain' ? 'Domain Monitors' : 'Keyword & Brand';
    const count = Number(row.count || 0);
    return {
      name: label,
      badge: String(row._id || 'M')[0].toUpperCase(),
      count,
      percent: percentLabel(count, totalMonItems),
      color: typeColors[row._id] || '#10b981',
    };
  });

  const topRules = topBreachAgg.map((b: any) => ({
    name: b._id || 'Unnamed Breach',
    count: Number(b.count || 0),
    change: percentLabel(Number(b.count || 0), Math.max(1, alertsInWindow)),
  }));

  const healthyCount = Math.max(0, activeMonitors - errorMonitors);
  const totalMonitorHealth = healthyCount + pausedMonitors + errorMonitors;
  const monitoringHealth = [
    { name: 'Healthy', value: healthyCount, percent: percentLabel(healthyCount, totalMonitorHealth), color: '#10b981' },
    { name: 'Paused', value: pausedMonitors, percent: percentLabel(pausedMonitors, totalMonitorHealth), color: '#f59e0b' },
    { name: 'Error', value: errorMonitors, percent: percentLabel(errorMonitors, totalMonitorHealth), color: '#ef4444' },
  ];

  const [activeMonAlerts, recentExposureAlerts, activeIntelFindings] = await Promise.all([
    MonitoringAlert.find({ status: { $in: ['active', 'investigating'] } })
      .sort({ triggeredAt: -1 })
      .limit(10)
      .lean(),
    Alert.find({ status: { $in: ['new', 'read'] } })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('watchlistItem', 'type valueEncrypted')
      .lean(),
    IntelFinding.find({ status: { $in: ['new', 'reviewing'] } })
      .sort({ detectedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const activeAlerts = [
    ...activeMonAlerts.map((m: any) => ({
      _id: String(m._id),
      title: m.title,
      severity: m.severity,
      source: m.source,
      sourceType: 'MonitoringAlert' as const,
      asset: m.asset,
      status: m.status,
      triggeredAt: m.triggeredAt,
      details: m.details,
    })),
    ...recentExposureAlerts.map((a: any) => ({
      _id: String(a._id),
      title: a.breachName,
      severity: String(a.severity || 'Medium').toLowerCase(),
      source: a.watchlistItem?.type === 'keyword' ? 'OSINT / Catalog' : 'Breach Monitoring',
      sourceType: 'Alert' as const,
      asset: formatMaskedWatchlistTarget(a.watchlistItem),
      status: a.status === 'new' ? 'active' : a.status === 'read' ? 'investigating' : 'resolved',
      triggeredAt: a.createdAt,
      details: a.breachDetails?.description,
    })),
    ...activeIntelFindings.map((f: any) => ({
      _id: String(f._id),
      title: f.title,
      severity: String(f.severity || 'Medium').toLowerCase(),
      source: f.sourceLabel || f.source || 'OSINT & Paste Intel',
      sourceType: 'IntelFinding' as const,
      asset: f.matchedWatchTargetMasked || 'Watchlist target',
      status:
        f.status === 'new'
          ? 'active'
          : f.status === 'reviewing'
          ? 'investigating'
          : f.status,
      triggeredAt: f.detectedAt || f.createdAt,
      details: f.snippet,
    })),
  ]
    .sort((a, b) => new Date(b.triggeredAt || 0).getTime() - new Date(a.triggeredAt || 0).getTime())
    .slice(0, 10);

  res.json({
    data: {
      timeRange,
      kpis,
      eventsOverTime,
      eventsBySeverity,
      topAssets,
      eventsBySource,
      topRules,
      monitoringHealth,
      activeAlerts,
    },
  });
}

export async function listMonitoringAlerts(req: Request, res: Response): Promise<void> {
  const { severity, status, search, limit = '20', page = '1' } = req.query;
  const filter: Record<string, any> = {};

  if (severity && severity !== 'all') {
    filter.severity = String(severity);
  }
  if (status && status !== 'all') {
    filter.status = String(status);
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ title: rx }, { source: rx }, { asset: rx }];
  }

  const p = Math.max(1, parseInt(String(page), 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 20));

  const [alerts, total] = await Promise.all([
    MonitoringAlert.find(filter)
      .sort({ triggeredAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    MonitoringAlert.countDocuments(filter),
  ]);

  res.json({
    data: {
      alerts,
      pagination: {
        page: p,
        limit: l,
        total,
        totalPages: Math.ceil(total / l) || 1,
      },
    },
  });
}

const updateMonitoringAlertSchema = z.object({
  status: z
    .enum([
      'active',
      'open',
      'new',
      'investigating',
      'reviewing',
      'read',
      'resolved',
      'false_positive',
    ])
    .optional(),
  details: z.string().trim().max(2000).optional(),
  source: z.string().trim().max(60).optional(),
  sourceType: z.string().trim().max(60).optional(),
});

function normalizeAlertModelHint(raw?: string): 'MonitoringAlert' | 'Alert' | 'IntelFinding' | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (v === 'monitoringalert') return 'MonitoringAlert';
  if (v === 'alert') return 'Alert';
  if (v === 'intelfinding') return 'IntelFinding';
  return null;
}

function mapStatusForMonitoringAlert(status: string): 'active' | 'investigating' | 'resolved' | 'false_positive' {
  if (status === 'open' || status === 'new' || status === 'active') return 'active';
  if (status === 'reviewing' || status === 'read' || status === 'investigating') return 'investigating';
  if (status === 'false_positive') return 'false_positive';
  return 'resolved';
}

function mapStatusForAlert(status: string): 'new' | 'read' | 'resolved' {
  if (status === 'open' || status === 'new' || status === 'active') return 'new';
  if (status === 'reviewing' || status === 'read' || status === 'investigating') return 'read';
  return 'resolved';
}

function mapStatusForIntelFinding(status: string): 'new' | 'reviewing' | 'resolved' | 'false_positive' {
  if (status === 'open' || status === 'new' || status === 'active') return 'new';
  if (status === 'reviewing' || status === 'read' || status === 'investigating') return 'reviewing';
  if (status === 'false_positive') return 'false_positive';
  return 'resolved';
}

export async function updateMonitoringAlert(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid alert ID.' } });
    return;
  }

  const body = updateMonitoringAlertSchema.parse(req.body || {});
  const explicitSource = normalizeAlertModelHint(body.sourceType || body.source);
  const candidates: Array<'MonitoringAlert' | 'Alert' | 'IntelFinding'> = explicitSource
    ? [explicitSource]
    : ['MonitoringAlert', 'Alert', 'IntelFinding'];

  let doc: any = null;
  let matchedSource: 'MonitoringAlert' | 'Alert' | 'IntelFinding' | null = null;
  let resourceName = 'monitoring_alert';
  let appliedMeta: Record<string, unknown> = {};

  for (const modelKey of candidates) {
    if (modelKey === 'MonitoringAlert') {
      const update: Record<string, any> = {};
      if (body.status) update.status = mapStatusForMonitoringAlert(body.status);
      if (body.details !== undefined) update.details = body.details;
      doc = await MonitoringAlert.findByIdAndUpdate(id, { $set: update }, { new: true });
      if (doc) {
        matchedSource = 'MonitoringAlert';
        resourceName = 'monitoring_alert';
        appliedMeta = { ...update, sourceType: matchedSource };
        break;
      }
    } else if (modelKey === 'Alert') {
      const update: Record<string, any> = {};
      if (body.status) update.status = mapStatusForAlert(body.status);
      if (body.details !== undefined) update['breachDetails.description'] = body.details;
      doc = await Alert.findByIdAndUpdate(id, { $set: update }, { new: true });
      if (doc) {
        matchedSource = 'Alert';
        resourceName = 'alert';
        appliedMeta = { status: update.status, sourceType: matchedSource };
        break;
      }
    } else if (modelKey === 'IntelFinding') {
      const update: Record<string, any> = {};
      if (body.status) update.status = mapStatusForIntelFinding(body.status);
      if (body.details !== undefined) update.snippet = body.details;
      doc = await IntelFinding.findByIdAndUpdate(id, { $set: update }, { new: true });
      if (doc) {
        matchedSource = 'IntelFinding';
        resourceName = 'intel_finding';
        appliedMeta = { status: update.status, sourceType: matchedSource };
        break;
      }
    }
  }

  if (!doc || !matchedSource) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Alert or finding not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'monitoring.alert_updated',
    resource: resourceName,
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: appliedMeta,
  });

  res.json({ data: doc, sourceType: matchedSource });
}

// ─── Threats & Alerts Dashboard Controller ────────────────────────────────────

export async function getThreatsSummary(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '24h';
  const startDate = parseRangeStart(range);
  const is24h = range === '24h' || range === '1d';

  const [
    totalAlerts,
    criticalAlerts,
    highAlerts,
    mediumAlerts,
    lowAlerts,
    resolvedAlerts,
    openCount,
    readCount,
    recentAlertsRaw,
    topAssetsRaw,
    topSourcesRaw,
    recentCatalog,
  ] = await Promise.all([
    Alert.countDocuments({ createdAt: { $gte: startDate } }),
    Alert.countDocuments({ severity: 'Critical', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ severity: 'High', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ severity: 'Medium', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ severity: 'Low', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ status: 'resolved', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ status: 'new', createdAt: { $gte: startDate } }),
    Alert.countDocuments({ status: 'read', createdAt: { $gte: startDate } }),
    Alert.find({ createdAt: { $gte: startDate } })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('watchlistItem', 'type valueEncrypted')
      .lean(),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$watchlistItem', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'watchlistitems',
          localField: '_id',
          foreignField: '_id',
          as: 'item',
        },
      },
      { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
    ]),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$breachName', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
    BreachCatalog.find().sort({ updatedAt: -1 }).limit(5).select('name breachedDate domain recordsCount isVerified').lean(),
  ]);

  const kpis = {
    totalAlerts: { value: totalAlerts.toLocaleString('en-US'), change: `${openCount} open`, period: `Last ${range}` },
    criticalAlerts: { value: criticalAlerts, change: percentLabel(criticalAlerts, totalAlerts), period: `Last ${range}` },
    highAlerts: { value: highAlerts, change: percentLabel(highAlerts, totalAlerts), period: `Last ${range}` },
    mediumAlerts: { value: mediumAlerts.toLocaleString('en-US'), change: percentLabel(mediumAlerts, totalAlerts), period: `Last ${range}` },
    lowAlerts: { value: lowAlerts, change: percentLabel(lowAlerts, totalAlerts), period: `Last ${range}` },
    resolvedAlerts: { value: resolvedAlerts.toLocaleString('en-US'), change: percentLabel(resolvedAlerts, totalAlerts), period: `Last ${range}` },
  };

  const timeMap = new Map<string, { critical: number; high: number; medium: number; low: number }>();
  for (const a of recentAlertsRaw) {
    const label = formatDateBucketLabel(new Date(a.createdAt), is24h);
    const row = timeMap.get(label) || { critical: 0, high: 0, medium: 0, low: 0 };
    if (a.severity === 'Critical') row.critical += 1;
    else if (a.severity === 'High') row.high += 1;
    else if (a.severity === 'Medium') row.medium += 1;
    else row.low += 1;
    timeMap.set(label, row);
  }
  const alertsOverTime = Array.from(timeMap.entries())
    .reverse()
    .map(([time, counts]) => ({ time, ...counts }));

  const alertsBySeverity = [
    { name: 'Critical', value: criticalAlerts, percent: percentLabel(criticalAlerts, totalAlerts), color: '#ef4444' },
    { name: 'High', value: highAlerts, percent: percentLabel(highAlerts, totalAlerts), color: '#f97316' },
    { name: 'Medium', value: mediumAlerts, percent: percentLabel(mediumAlerts, totalAlerts), color: '#eab308' },
    { name: 'Low', value: lowAlerts, percent: percentLabel(lowAlerts, totalAlerts), color: '#3b82f6' },
  ];

  const alertsByStatus = [
    { name: 'Open', value: openCount, percent: percentLabel(openCount, totalAlerts), color: '#3b82f6' },
    { name: 'Investigating', value: readCount, percent: percentLabel(readCount, totalAlerts), color: '#f59e0b' },
    { name: 'Resolved', value: resolvedAlerts, percent: percentLabel(resolvedAlerts, totalAlerts), color: '#10b981' },
  ];

  const recentAlerts = recentAlertsRaw.slice(0, 20).map((a: any) => ({
    id: String(a._id),
    title: a.breachName,
    subtitle: a.breachDetails?.industry || (a.isBaseline ? 'Historical baseline exposure' : 'New exposure alert'),
    severity: String(a.severity || 'Medium').toLowerCase(),
    source: a.watchlistItem?.type === 'keyword' ? 'OSINT & Catalog' : 'Breach Monitor',
    sourceType: 'Alert' as const,
    asset: formatMaskedWatchlistTarget(a.watchlistItem),
    status: a.status === 'new' ? 'open' : a.status === 'read' ? 'investigating' : 'resolved',
    detectedAt: new Date(a.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  }));

  const assetColors = ['#f43f5e', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7'];
  const topAffectedAssets = topAssetsRaw.map((t: any, idx: number) => ({
    name: formatMaskedWatchlistTarget(t.item || { _id: t._id }),
    count: Number(t.count || 0),
    color: assetColors[idx % assetColors.length],
  }));

  const srcColors = ['#3b82f6', '#ef4444', '#10b981', '#a855f7', '#f59e0b'];
  const topThreatSources = topSourcesRaw.map((s: any, idx: number) => ({
    name: s._id || 'Breach Alert',
    badge: String(s._id || 'B')[0].toUpperCase(),
    count: Number(s.count || 0),
    percent: percentLabel(Number(s.count || 0), totalAlerts),
    color: srcColors[idx % srcColors.length],
  }));

  const threatIntelFeed = recentCatalog.map((b: any) => ({
    id: String(b._id),
    title: b.name,
    subtitle: b.domain
      ? `Domain: ${b.domain}${b.recordsCount ? ` · ${Number(b.recordsCount).toLocaleString()} records` : ''}`
      : 'Catalog breach entry',
    timeAgo: b.breachedDate ? new Date(b.breachedDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short' }) : 'Date not reported',
    severity: b.recordsCount && b.recordsCount >= 1_000_000 ? 'critical' : b.isVerified ? 'high' : 'medium',
  }));

  res.json({
    data: {
      range,
      kpis,
      alertsOverTime,
      alertsBySeverity,
      alertsByStatus,
      recentAlerts,
      topAffectedAssets,
      topThreatSources,
      threatIntelFeed,
    },
  });
}

// ─── Scans Dashboard Controller ───────────────────────────────────────────────

export async function getScansSummary(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '30d';
  const startDate = parseRangeStart(range);

  const [
    totalScans,
    completedScans,
    runningScans,
    failedScans,
    pendingScans,
    activeWatchlistCount,
    criticalFindings,
    alertSeverityAgg,
    scansRaw,
    scannedAgg,
    watchlistByType,
    topAssetsRaw,
    scheduledWatchlistDocs,
  ] = await Promise.all([
    Scan.countDocuments({ createdAt: { $gte: startDate } }),
    Scan.countDocuments({ status: 'completed', createdAt: { $gte: startDate } }),
    Scan.countDocuments({ status: 'running', createdAt: { $gte: startDate } }),
    Scan.countDocuments({ status: 'failed', createdAt: { $gte: startDate } }),
    Scan.countDocuments({ status: 'pending', createdAt: { $gte: startDate } }),
    WatchlistItem.countDocuments({ status: 'active' }),
    Alert.countDocuments({ severity: 'Critical', createdAt: { $gte: startDate } }),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } },
    ]),
    Scan.find({ createdAt: { $gte: startDate } })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('owner', 'name email')
      .lean(),
    Scan.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: null, itemsScanned: { $sum: '$itemsScanned' }, newFindings: { $sum: '$newFindings' } } },
    ]),
    WatchlistItem.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
    Alert.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$watchlistItem', count: { $sum: 1 }, critical: { $sum: { $cond: [{ $eq: ['$severity', 'Critical'] }, 1, 0] } } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'watchlistitems', localField: '_id', foreignField: '_id', as: 'item' } },
      { $unwind: { path: '$item', preserveNullAndEmptyArrays: true } },
    ]),
    WatchlistItem.find({ status: 'active' }).sort({ updatedAt: -1 }).limit(5).lean(),
  ]);

  const totalItemsScanned = Number(scannedAgg[0]?.itemsScanned || 0);

  const kpis = {
    totalScans: { value: totalScans.toLocaleString('en-US'), change: `${pendingScans} queued`, period: `Last ${range}` },
    completedScans: { value: completedScans.toLocaleString('en-US'), change: percentLabel(completedScans, totalScans), period: `Last ${range}` },
    runningScans: { value: runningScans + pendingScans, change: `${failedScans} failed`, period: `Last ${range}` },
    scheduledScans: { value: activeWatchlistCount, change: 'Active watchlist targets', period: 'Current' },
    criticalFindings: { value: criticalFindings, change: 'Critical alerts created', period: `Last ${range}` },
    assetsScanned: { value: totalItemsScanned.toLocaleString('en-US'), change: 'Items evaluated', period: `Last ${range}` },
  };

  const dayMap = new Map<string, { completed: number; running: number; failed: number }>();
  for (const s of scansRaw) {
    const label = formatDateBucketLabel(new Date(s.createdAt), false);
    const entry = dayMap.get(label) || { completed: 0, running: 0, failed: 0 };
    if (s.status === 'completed' || s.status === 'partial') entry.completed += 1;
    else if (s.status === 'running' || s.status === 'pending') entry.running += 1;
    else entry.failed += 1;
    dayMap.set(label, entry);
  }
  const scanActivityOverTime = Array.from(dayMap.entries())
    .reverse()
    .map(([date, vals]) => ({ date, ...vals }));

  const sevMap = new Map<string, number>();
  for (const row of alertSeverityAgg) sevMap.set(String(row._id), Number(row.count));
  const sevTotal = Array.from(sevMap.values()).reduce((a, b) => a + b, 0);
  const vulnerabilitiesBySeverity = ['Critical', 'High', 'Medium', 'Low'].map((name) => {
    const value = sevMap.get(name) || 0;
    return { name, value, percent: percentLabel(value, sevTotal), color: SEV_COLORS[name] || '#64748b' };
  });

  const scanStatusDistribution = [
    { name: 'Completed', value: completedScans, percent: percentLabel(completedScans, totalScans), color: '#10b981' },
    { name: 'Running', value: runningScans, percent: percentLabel(runningScans, totalScans), color: '#3b82f6' },
    { name: 'Failed', value: failedScans, percent: percentLabel(failedScans, totalScans), color: '#ef4444' },
    { name: 'Pending', value: pendingScans, percent: percentLabel(pendingScans, totalScans), color: '#06b6d4' },
  ];

  const recentScans = scansRaw.slice(0, 20).map((s: any) => {
    const durMs =
      s.finishedAt && s.startedAt
        ? Math.max(0, new Date(s.finishedAt).getTime() - new Date(s.startedAt).getTime())
        : 0;
    return {
      id: String(s._id),
      name: s.trigger === 'manual' ? 'Manual Watchlist Scan' : 'Scheduled Watchlist Scan',
      target: s.owner?.name || (s.owner?.email ? maskEmail(s.owner.email) : `Owner #${String(s.owner).slice(-6)}`),
      scanType: s.trigger === 'manual' ? 'Manual Trigger' : 'Scheduled Sweep',
      typeBadge: s.trigger === 'manual' ? 'M' : 'S',
      status: s.status === 'partial' ? 'completed' : s.status === 'pending' ? 'running' : s.status,
      vulnerabilities: {
        critical: s.newFindings > 0 ? s.newFindings : 0,
        high: 0,
        medium: 0,
        low: s.itemsScanned || 0,
        info: 0,
      },
      startedAt: new Date(s.startedAt || s.createdAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      duration: durMs > 0 ? formatDurationMs(durMs) : s.status === 'running' ? 'In progress' : '0s',
    };
  });

  const maxAssetHits = Math.max(1, ...topAssetsRaw.map((a: any) => Number(a.count || 0)));
  const topVulnerableAssets = topAssetsRaw.map((a: any) => ({
    name: formatMaskedWatchlistTarget(a.item || { _id: a._id }),
    badge: String(a.item?.type || 'W')[0].toUpperCase(),
    count: Number(a.count || 0),
    severity: a.critical > 0 ? 'Critical' : 'Medium',
    severityColor: a.critical > 0 ? '#ef4444' : '#eab308',
    pct: Math.round((Number(a.count || 0) / maxAssetHits) * 100),
  }));

  const scanTypeColors: Record<string, string> = { email: '#3b82f6', domain: '#06b6d4', keyword: '#8b5cf6' };
  const scanTypes = watchlistByType.map((t: any) => ({
    name: t._id === 'email' ? 'Email Breach Scan' : t._id === 'domain' ? 'Domain Exposure Scan' : 'Keyword & Paste OSINT',
    badge: String(t._id || 'S')[0].toUpperCase(),
    count: Number(t.count || 0),
    change: 'Active monitors',
    color: scanTypeColors[t._id] || '#6366f1',
  }));

  const scheduledScans = scheduledWatchlistDocs.map((w: any) => ({
    id: String(w._id),
    name: `${String(w.type).toUpperCase()} Monitor`,
    target: formatMaskedWatchlistTarget(w),
    schedule: w.status === 'active' ? 'Daily Worker Sweep' : 'Paused',
    nextRun: w.lastCheckedAt ? `Last: ${formatRelativeTime(w.lastCheckedAt)}` : 'Pending first scan',
    status: w.status === 'active' ? 'active' : 'paused',
  }));

  res.json({
    data: {
      range,
      kpis,
      scanActivityOverTime,
      vulnerabilitiesBySeverity,
      scanStatusDistribution,
      recentScans,
      topVulnerableAssets,
      scanTypes,
      scheduledScans,
    },
  });
}

// ─── Dark Web & Paste Intelligence Controller ─────────────────────────────────

export async function getDarkWebSummary(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '30d';
  const startDate = parseRangeStart(range);

  const [
    totalMentions,
    newMentions,
    highRiskMentions,
    dataBreachMentions,
    distinctTargets,
    findingsRaw,
    sevAgg,
    categoryAgg,
    sourceAgg,
    topTargetsAgg,
    catalogCount,
  ] = await Promise.all([
    IntelFinding.countDocuments({ detectedAt: { $gte: startDate } }),
    IntelFinding.countDocuments({ status: 'new', detectedAt: { $gte: startDate } }),
    IntelFinding.countDocuments({ severity: { $in: ['Critical', 'High'] }, detectedAt: { $gte: startDate } }),
    IntelFinding.countDocuments({ category: 'dark_web', detectedAt: { $gte: startDate } }),
    WatchlistItem.distinct('valueHash'),
    IntelFinding.find({ detectedAt: { $gte: startDate } })
      .sort({ detectedAt: -1 })
      .limit(50)
      .lean(),
    IntelFinding.aggregate([
      { $match: { detectedAt: { $gte: startDate } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } },
    ]),
    IntelFinding.aggregate([
      { $match: { detectedAt: { $gte: startDate } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
    IntelFinding.aggregate([
      { $match: { detectedAt: { $gte: startDate } } },
      { $group: { _id: '$sourceLabel', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 6 },
    ]),
    IntelFinding.aggregate([
      { $match: { detectedAt: { $gte: startDate } } },
      { $group: { _id: '$matchedWatchTargetMasked', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
    BreachCatalog.countDocuments(),
  ]);

  const kpis = {
    totalMentions: { value: totalMentions.toLocaleString('en-US'), change: `${catalogCount} catalog breaches`, period: `Last ${range}` },
    newMentions: { value: newMentions.toLocaleString('en-US'), change: 'Unreviewed findings', period: `Last ${range}` },
    highRiskMentions: { value: highRiskMentions, change: percentLabel(highRiskMentions, totalMentions), period: `Last ${range}` },
    dataBreachMentions: { value: dataBreachMentions, change: 'Catalog correlations', period: `Last ${range}` },
    domainsMentioned: { value: distinctTargets.length.toLocaleString('en-US'), change: 'Watched targets', period: 'Current' },
    sourcesMonitored: { value: Math.max(sourceAgg.length, 3), change: 'Active OSINT & Paste feeds', period: 'Current' },
  };

  const dayMap = new Map<string, { total: number; highRisk: number; breaches: number }>();
  for (const f of findingsRaw) {
    const label = formatDateBucketLabel(new Date(f.detectedAt || f.createdAt), false);
    const row = dayMap.get(label) || { total: 0, highRisk: 0, breaches: 0 };
    row.total += 1;
    if (f.severity === 'Critical' || f.severity === 'High') row.highRisk += 1;
    if (f.category === 'dark_web') row.breaches += 1;
    dayMap.set(label, row);
  }
  const mentionsOverTime = Array.from(dayMap.entries())
    .reverse()
    .map(([date, vals]) => ({ date, ...vals }));

  const sevMap = new Map<string, number>();
  for (const r of sevAgg) sevMap.set(String(r._id), Number(r.count));
  const mentionsBySeverity = ['Critical', 'High', 'Medium', 'Low'].map((name) => {
    const value = sevMap.get(name) || 0;
    return { name, value, percent: percentLabel(value, totalMentions), color: SEV_COLORS[name] || '#64748b' };
  });

  const catLabels: Record<string, { name: string; color: string }> = {
    paste: { name: 'Paste Sites', color: '#f97316' },
    dark_web: { name: 'Dark Web & Breach Feeds', color: '#8b5cf6' },
    brand_keyword: { name: 'Brand & Keyword Mentions', color: '#3b82f6' },
    osint: { name: 'OSINT Infrastructure', color: '#06b6d4' },
  };
  const mentionsBySourceType = categoryAgg.map((c: any) => {
    const meta = catLabels[c._id] || { name: String(c._id), color: '#64748b' };
    const value = Number(c.count || 0);
    return { name: meta.name, value, percent: percentLabel(value, totalMentions), color: meta.color };
  });

  const recentMentions = findingsRaw.slice(0, 20).map((f: any) => ({
    id: String(f._id),
    title: f.title,
    subtitle: f.snippet, // Already masked by pre('validate') hook
    severity: String(f.severity || 'Medium').toLowerCase(),
    source: f.sourceLabel || f.source,
    sourceType: 'IntelFinding' as const,
    type: f.type,
    exposedData: f.matchedWatchTargetMasked,
    detectedAt: new Date(f.detectedAt || f.createdAt).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  }));

  const typeCounts = new Map<string, number>();
  for (const f of findingsRaw) {
    const label = String(f.type || 'other');
    typeCounts.set(label, (typeCounts.get(label) || 0) + 1);
  }
  const maxType = Math.max(1, ...Array.from(typeCounts.values()));
  const topExposedDataTypes = Array.from(typeCounts.entries()).map(([name, count]) => ({
    name,
    count,
    percent: percentLabel(count, findingsRaw.length),
    pct: Math.round((count / maxType) * 100),
  }));

  const topKeywords = topTargetsAgg.map((k: any) => ({
    keyword: k._id || 'Unknown',
    mentions: Number(k.count || 0),
    change: percentLabel(Number(k.count || 0), totalMentions),
  }));

  const monitoredSources = sourceAgg.map((s: any) => ({
    source: s._id || 'Public OSINT Feed',
    type: 'Legitimate OSINT / Paste',
    mentions: Number(s.count || 0),
    status: 'active',
  }));

  const darkWebAlerts = findingsRaw.slice(0, 5).map((f: any) => ({
    id: String(f._id),
    title: f.title,
    subtitle: `${f.matchedWatchTargetMasked} (${f.sourceLabel || f.source})`,
    timeAgo: formatRelativeTime(f.detectedAt || f.createdAt),
    severity: String(f.severity || 'Medium').toLowerCase(),
  }));

  res.json({
    data: {
      range,
      kpis,
      mentionsOverTime,
      mentionsBySeverity,
      mentionsBySourceType,
      recentMentions,
      topExposedDataTypes,
      topKeywords,
      monitoredSources,
      darkWebAlerts,
    },
  });
}

// ─── Reports Dashboard Controller ─────────────────────────────────────────────

export async function getReportsSummary(req: Request, res: Response): Promise<void> {
  const range = (req.query.range as string) || '30d';
  const startDate = parseRangeStart(range);

  const [
    reportsTotal,
    completedReports,
    queuedReports,
    failedReports,
    emailSentDeliveries,
    emailFailedDeliveries,
    storageAgg,
    reportsByTypeAgg,
    reportsByFormatAgg,
    recentReportDocs,
    topGeneratorsAgg,
  ] = await Promise.all([
    Report.countDocuments({ createdAt: { $gte: startDate } }),
    Report.countDocuments({ status: 'done', createdAt: { $gte: startDate } }),
    Report.countDocuments({ status: { $in: ['queued', 'running'] }, createdAt: { $gte: startDate } }),
    Report.countDocuments({ status: 'failed', createdAt: { $gte: startDate } }),
    DeliveryLog.countDocuments({ status: 'sent', createdAt: { $gte: startDate } }),
    DeliveryLog.countDocuments({ status: 'failed', createdAt: { $gte: startDate } }),
    Report.aggregate([{ $group: { _id: null, totalBytes: { $sum: { $ifNull: ['$sizeBytes', 0] } } } }]),
    Report.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$type', count: { $sum: 1 } } },
    ]),
    Report.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$format', count: { $sum: 1 }, bytes: { $sum: { $ifNull: ['$sizeBytes', 0] } } } },
    ]),
    Report.find({ createdAt: { $gte: startDate } })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('owner', 'name email')
      .lean(),
    Report.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$owner', reports: { $sum: 1 } } },
      { $sort: { reports: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
    ]),
  ]);

  const totalBytes = Number(storageAgg[0]?.totalBytes || 0);
  const kpis = {
    reportsGenerated: { value: reportsTotal.toLocaleString('en-US'), change: `${completedReports} ready`, period: `Last ${range}` },
    scheduledReports: { value: queuedReports.toLocaleString('en-US'), change: 'Queued / running', period: `Last ${range}` },
    reportDownloads: { value: completedReports.toLocaleString('en-US'), change: percentLabel(completedReports, reportsTotal), period: `Last ${range}` },
    emailDeliveries: { value: emailSentDeliveries.toLocaleString('en-US'), change: 'Integration deliveries', period: `Last ${range}` },
    failedDeliveries: { value: failedReports + emailFailedDeliveries, change: `${failedReports} failed reports`, period: `Last ${range}` },
    storageUsed: { value: formatBytes(totalBytes), change: 'Disk footprint', period: 'All non-expired' },
  };

  const dayMap = new Map<string, { generated: number; downloads: number }>();
  for (const r of recentReportDocs) {
    const label = formatDateBucketLabel(new Date(r.createdAt), false);
    const row = dayMap.get(label) || { generated: 0, downloads: 0 };
    row.generated += 1;
    if (r.status === 'done') row.downloads += 1;
    dayMap.set(label, row);
  }
  const reportsOverTime = Array.from(dayMap.entries())
    .reverse()
    .map(([date, vals]) => ({ date, ...vals }));

  const typeMeta: Record<string, { name: string; color: string }> = {
    exposure_summary: { name: 'Exposure Summary', color: '#8b5cf6' },
    watchlist_status: { name: 'Watchlist Status', color: '#3b82f6' },
    alert_history: { name: 'Alert History', color: '#10b981' },
  };
  const reportsByType = reportsByTypeAgg.map((t: any) => {
    const meta = typeMeta[t._id] || { name: String(t._id), color: '#06b6d4' };
    const value = Number(t.count || 0);
    return { name: meta.name, value, percent: percentLabel(value, reportsTotal), color: meta.color };
  });

  const formatColors: Record<string, string> = { pdf: '#ef4444', csv: '#10b981' };
  const reportsByFormat = reportsByFormatAgg.map((f: any) => {
    const value = Number(f.count || 0);
    return {
      name: String(f._id || '').toUpperCase(),
      value,
      percent: percentLabel(value, reportsTotal),
      color: formatColors[f._id] || '#3b82f6',
    };
  });

  const recentReports = recentReportDocs.map((r: any) => ({
    id: String(r._id),
    name: r.fileName || typeMeta[r.type]?.name || r.type,
    subtitle: r.owner?.email ? maskEmail(r.owner.email) : 'BreachRadar User',
    type: typeMeta[r.type]?.name || r.type,
    format: String(r.format || 'PDF').toUpperCase(),
    generatedBy: r.owner?.name || 'User',
    generatedAt: new Date(r.createdAt).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
    status: r.status === 'done' ? 'completed' : r.status === 'failed' ? 'failed' : 'processing',
    size: formatBytes(Number(r.sizeBytes || 0)),
  }));

  const topGenerators = topGeneratorsAgg.map((g: any) => ({
    name: g.user?.name || (g.user?.email ? maskEmail(g.user.email) : 'User'),
    reports: Number(g.reports || 0),
    change: percentLabel(Number(g.reports || 0), reportsTotal),
  }));

  const reportsByOrg = topGenerators.map((g) => ({
    name: g.name,
    count: g.reports,
    change: g.change,
  }));

  const reportStorage = {
    totalUsed: formatBytes(totalBytes),
    totalCapacity: '5.00 GB',
    availablePct: totalBytes > 0 ? `${Math.max(0, 100 - (totalBytes / (5 * 1024 * 1024 * 1024)) * 100).toFixed(1)}%` : '100.0%',
    availableText: formatBytes(Math.max(0, 5 * 1024 * 1024 * 1024 - totalBytes)),
    breakdown: reportsByFormatAgg.map((f: any) => ({
      name: `${String(f._id).toUpperCase()} Files`,
      size: formatBytes(Number(f.bytes || 0)),
      percent: percentLabel(Number(f.bytes || 0), totalBytes),
      color: formatColors[f._id] || '#3b82f6',
      value: Number(f.bytes || 0),
    })),
  };

  res.json({
    data: {
      range,
      kpis,
      reportsOverTime,
      reportsByType,
      reportsByFormat,
      recentReports,
      scheduledReports: [],
      topGenerators,
      reportsByOrg,
      reportStorage,
    },
  });
}
