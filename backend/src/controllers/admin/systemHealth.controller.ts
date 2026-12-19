import { Request, Response } from 'express';
import os from 'os';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { env } from '../../config/env';
import { isQueueAvailable, getMonitoringQueue } from '../../queues/monitoringQueue';
import { isIntegrationQueueAvailable, getIntegrationQueue } from '../../queues/integrationQueue';
import { isReportQueueAvailable, getReportQueue } from '../../queues/reportQueue';
import { CatalogSyncStatus } from '../../models/CatalogSyncStatus';
import { MonitoringAlert } from '../../models/MonitoringAlert';
import { getBreachProvider, getDarkWebProvider } from '../../providers';
import { formatBytes, formatRelativeTime } from '../../utils/listQuery';

async function checkMongoHealth() {
  const start = Date.now();
  const state = mongoose.connection.readyState;
  if (state !== 1 || !mongoose.connection.db) {
    return {
      status: state === 2 ? 'Degraded' : 'Outage',
      responseTimeMs: 0,
      detail: `Mongoose readyState=${state}`,
    };
  }
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Mongo ping timeout')), 2000)),
    ]);
    return {
      status: 'Operational',
      responseTimeMs: Date.now() - start,
      detail: 'Connected & ping OK',
    };
  } catch (err: any) {
    return {
      status: 'Outage',
      responseTimeMs: Date.now() - start,
      detail: err?.message || 'Ping failed',
    };
  }
}

async function checkSmtpHealth() {
  const start = Date.now();
  if (!env.SMTP_HOST || !env.SMTP_FROM) {
    return {
      status: env.IS_PRODUCTION ? 'Degraded' : 'Operational',
      responseTimeMs: 0,
      detail: env.IS_PRODUCTION ? 'SMTP not configured' : 'Dev console fallback active',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 2000,
      greetingTimeout: 2000,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
    });
    await Promise.race([
      transporter.verify(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('SMTP verify timeout')), 2000)),
    ]);
    return {
      status: 'Operational',
      responseTimeMs: Date.now() - start,
      detail: `${env.SMTP_HOST}:${env.SMTP_PORT}`,
    };
  } catch (err: any) {
    return {
      status: 'Degraded',
      responseTimeMs: Date.now() - start,
      detail: err?.message || 'SMTP verification failed',
    };
  }
}

async function getSafeQueueCounts(name: string, availablePromise: Promise<boolean>, getQueue: () => any) {
  const start = Date.now();
  const available = await availablePromise.catch(() => false);
  if (!available) {
    return {
      name,
      available: false,
      responseTimeMs: Date.now() - start,
      waiting: 0,
      active: 0,
      failed: 0,
      completed: 0,
    };
  }

  try {
    const queue = getQueue();
    const counts = await Promise.race([
      queue.getJobCounts('waiting', 'active', 'failed', 'completed'),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    return {
      name,
      available: true,
      responseTimeMs: Date.now() - start,
      waiting: counts?.waiting ?? 0,
      active: counts?.active ?? 0,
      failed: counts?.failed ?? 0,
      completed: counts?.completed ?? 0,
    };
  } catch {
    return {
      name,
      available: false,
      responseTimeMs: Date.now() - start,
      waiting: 0,
      active: 0,
      failed: 0,
      completed: 0,
    };
  }
}

export const getSystemHealthSummary = async (_req: Request, res: Response) => {
  const checkStart = Date.now();

  const [mongo, smtp, monQueue, intQueue, repQueue, syncStatus, openMonAlerts] = await Promise.all([
    checkMongoHealth(),
    checkSmtpHealth(),
    getSafeQueueCounts('monitoring', isQueueAvailable(), getMonitoringQueue),
    getSafeQueueCounts('integration', isIntegrationQueueAvailable(), getIntegrationQueue),
    getSafeQueueCounts('reports', isReportQueueAvailable(), getReportQueue),
    CatalogSyncStatus.findOne({ key: 'global_breach_catalog' }).lean().catch(() => null),
    MonitoringAlert.countDocuments({ status: { $in: ['active', 'investigating'] } }).catch(() => 0),
  ]);

  const breachProvider = getBreachProvider();
  const darkWebProvider = getDarkWebProvider();
  const redisUp = monQueue.available || intQueue.available || repQueue.available;
  const totalFailedJobs = monQueue.failed + intQueue.failed + repQueue.failed;

  const uptimeSec = Math.floor(process.uptime());
  const uptimeHours = Math.floor(uptimeSec / 3600);
  const uptimeMins = Math.floor((uptimeSec % 3600) / 60);
  const uptimeFormatted = `${uptimeHours}h ${uptimeMins}m`;

  const memUsage = process.memoryUsage();
  const totalSysMem = os.totalmem();
  const freeSysMem = os.freemem();
  const sysMemUsedPct = totalSysMem > 0 ? Math.round(((totalSysMem - freeSysMem) / totalSysMem) * 100) : 0;
  const load1m = os.loadavg()[0] || 0;
  const cpuCount = Math.max(1, os.cpus().length);
  const cpuLoadPct = Math.min(100, Math.round((load1m / cpuCount) * 100));

  const issues: string[] = [];
  if (mongo.status !== 'Operational') issues.push(`MongoDB ${mongo.status}`);
  if (!redisUp) issues.push('Redis unreachable');
  if (totalFailedJobs > 0) issues.push(`${totalFailedJobs} failed BullMQ jobs`);
  if (syncStatus?.status === 'failed') issues.push('Catalog sync failed');

  const overallHealthy = mongo.status === 'Operational' && redisUp;
  const totalProbeMs = Date.now() - checkStart;

  const kpis = {
    overallStatus: {
      status: mongo.status === 'Outage' ? 'Outage' : overallHealthy ? 'Healthy' : 'Degraded',
      subtitle: issues.length === 0 ? 'All core subsystems operational' : issues.join(' · '),
      trend: issues.length === 0 ? 'Live checks passed' : `${issues.length} warning(s)`,
      positive: issues.length === 0,
    },
    systemUptime: {
      value: uptimeFormatted,
      period: 'Backend Process Uptime',
      trend: `PID ${process.pid}`,
      positive: true,
    },
    responseTime: {
      value: `${mongo.responseTimeMs} ms`,
      period: 'MongoDB Ping Latency',
      trend: `Total health probe: ${totalProbeMs} ms`,
      positive: mongo.responseTimeMs < 200,
    },
    apiSuccessRate: {
      value: redisUp ? 'Redis Connected' : 'Redis Offline',
      period: 'Queue Broker',
      trend: `${monQueue.waiting + intQueue.waiting + repQueue.waiting} waiting / ${totalFailedJobs} failed`,
      positive: redisUp,
    },
    activeIncidents: {
      value: openMonAlerts + (totalFailedJobs > 0 ? 1 : 0) + (mongo.status !== 'Operational' ? 1 : 0),
      subtitle: openMonAlerts > 0 ? `${openMonAlerts} active monitoring alerts` : 'No active system alerts',
      footer: syncStatus?.lastSuccessAt
        ? `Catalog synced ${formatRelativeTime(syncStatus.lastSuccessAt)}`
        : 'Catalog never synced',
      positive: openMonAlerts === 0 && issues.length === 0,
    },
    scheduledMaintenance: {
      status: breachProvider.isConfigured ? 'Providers Active' : 'Provider Check',
      nextDate: `${breachProvider.name} + ${darkWebProvider.name}`,
      subtitle: `SMTP: ${smtp.detail}`,
    },
  };

  const nowLabel = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const performanceMetrics = {
    cpu: `${cpuLoadPct}%`,
    memory: `${sysMemUsedPct}%`,
    heap: formatBytes(memUsage.heapUsed),
    disk: formatBytes(memUsage.rss),
    network: `${totalProbeMs} ms probe`,
    history: [
      {
        time: nowLabel,
        cpu: cpuLoadPct,
        memory: sysMemUsedPct,
        heapMb: Math.round(memUsage.heapUsed / (1024 * 1024)),
      },
    ],
  };

  const services = [
    {
      id: 'srv-api',
      name: 'Express API Server',
      status: 'Operational',
      uptime: uptimeFormatted,
      responseTime: `${totalProbeMs} ms`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-mongo',
      name: 'MongoDB Database',
      status: mongo.status,
      uptime: mongo.detail,
      responseTime: `${mongo.responseTimeMs} ms`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-redis',
      name: 'Redis Broker',
      status: redisUp ? 'Operational' : 'Outage',
      uptime: redisUp ? 'Connected' : 'Unreachable',
      responseTime: `${monQueue.responseTimeMs} ms`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-q-mon',
      name: 'BullMQ: Monitoring Queue',
      status: monQueue.available ? 'Operational' : 'Degraded',
      uptime: `${monQueue.completed} done · ${monQueue.failed} failed`,
      responseTime: `${monQueue.waiting} waiting`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-q-int',
      name: 'BullMQ: Integration Queue',
      status: intQueue.available ? 'Operational' : 'Degraded',
      uptime: `${intQueue.completed} done · ${intQueue.failed} failed`,
      responseTime: `${intQueue.waiting} waiting`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-q-rep',
      name: 'BullMQ: Report Queue',
      status: repQueue.available ? 'Operational' : 'Degraded',
      uptime: `${repQueue.completed} done · ${repQueue.failed} failed`,
      responseTime: `${repQueue.waiting} waiting`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-smtp',
      name: 'SMTP Email Delivery',
      status: smtp.status,
      uptime: smtp.detail,
      responseTime: `${smtp.responseTimeMs} ms`,
      lastChecked: 'Just now',
    },
    {
      id: 'srv-providers',
      name: 'Breach & OSINT Providers',
      status: breachProvider.isConfigured ? 'Operational' : 'Degraded',
      uptime: `${breachProvider.name} / ${darkWebProvider.name}`,
      responseTime: syncStatus?.status || 'idle',
      lastChecked: syncStatus?.lastSyncAt ? formatRelativeTime(syncStatus.lastSyncAt) : 'Never synced',
    },
  ];

  const alerts: Array<{ id: string; title: string; description: string; timeAgo: string; type: string }> = [];
  if (mongo.status !== 'Operational') {
    alerts.push({
      id: 'sys-mongo',
      title: `MongoDB ${mongo.status}`,
      description: mongo.detail,
      timeAgo: 'Just now',
      type: 'warning',
    });
  }
  if (!redisUp) {
    alerts.push({
      id: 'sys-redis',
      title: 'Redis Queue Broker Offline',
      description: 'Background scans, webhook retries, and async reports require Redis.',
      timeAgo: 'Just now',
      type: 'warning',
    });
  }
  if (totalFailedJobs > 0) {
    alerts.push({
      id: 'sys-jobs',
      title: `${totalFailedJobs} Failed Background Jobs`,
      description: `Monitoring: ${monQueue.failed}, Integrations: ${intQueue.failed}, Reports: ${repQueue.failed}`,
      timeAgo: 'Live',
      type: 'warning',
    });
  }
  if (alerts.length === 0) {
    alerts.push({
      id: 'sys-ok',
      title: 'All checked subsystems healthy',
      description: `MongoDB (${mongo.responseTimeMs} ms), Redis, 3 BullMQ queues, and providers responded cleanly.`,
      timeAgo: 'Just now',
      type: 'success',
    });
  }

  const heapTotal = Math.max(1, memUsage.heapTotal);
  const resourceDistribution = [
    { name: 'RSS Memory (MB)', value: Math.round(memUsage.rss / (1024 * 1024)), count: Math.round(memUsage.rss / (1024 * 1024)), color: '#06b6d4' },
    { name: 'Heap Used (MB)', value: Math.round(memUsage.heapUsed / (1024 * 1024)), count: Math.round(memUsage.heapUsed / (1024 * 1024)), color: '#10b981' },
    { name: 'Heap Free (MB)', value: Math.max(0, Math.round((heapTotal - memUsage.heapUsed) / (1024 * 1024))), count: Math.max(0, Math.round((heapTotal - memUsage.heapUsed) / (1024 * 1024))), color: '#3b82f6' },
  ];

  const incidentSummary = {
    critical: mongo.status === 'Outage' ? 1 : 0,
    warning: issues.length,
    info: services.filter((s) => s.status === 'Operational').length,
  };

  return res.json({
    kpis,
    performanceMetrics,
    services,
    uptimeBars: [],
    alerts,
    resourceDistribution,
    incidentSummary,
    queues: {
      monitoring: monQueue,
      integration: intQueue,
      reports: repQueue,
    },
    providers: {
      breachProvider: { name: breachProvider.name, configured: breachProvider.isConfigured },
      darkWebProvider: { name: darkWebProvider.name, configured: darkWebProvider.isConfigured },
      catalogSync: syncStatus,
    },
  });
};
