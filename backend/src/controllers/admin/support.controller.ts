import { Request, Response } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { SupportTicket } from '../../models/SupportTicket';
import { User } from '../../models/User';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { escapeRegex, formatRelativeTime, percentLabel } from '../../utils/listQuery';
import { maskEmail } from '../../utils/adminMasking';

const SLA_HOURS_BY_PRIORITY: Record<'High' | 'Medium' | 'Low', number> = {
  High: 4,
  Medium: 24,
  Low: 48,
};

function computeEffectiveSla(ticket: any): 'In Progress' | 'SLA Breached' | 'Met' {
  if (ticket.status === 'Resolved') {
    if (ticket.slaDueAt && ticket.resolvedAt && new Date(ticket.resolvedAt) > new Date(ticket.slaDueAt)) {
      return 'SLA Breached';
    }
    return 'Met';
  }
  if (ticket.slaDueAt && new Date() > new Date(ticket.slaDueAt)) {
    return 'SLA Breached';
  }
  return ticket.sla === 'SLA Breached' ? 'SLA Breached' : 'In Progress';
}

function serializeTicket(doc: any) {
  return {
    id: String(doc._id),
    ticketId: doc.ticketId,
    subject: doc.subject,
    description: doc.description || '',
    organization: doc.organization || 'Individual',
    requester: doc.requester,
    requesterEmail: doc.requesterEmail ? maskEmail(doc.requesterEmail) : '',
    priority: doc.priority,
    status: doc.status,
    sla: computeEffectiveSla(doc),
    updatedAt: formatRelativeTime(doc.updatedAt || doc.createdAt),
    createdAt: doc.createdAt,
    assignee: doc.assignee || 'Unassigned',
    category: doc.category || 'General',
  };
}

export const getSupportSummary = async (req: Request, res: Response) => {
  const { status, priority, q } = req.query as Record<string, string | undefined>;

  const filter: Record<string, any> = {};
  if (status && status !== 'all') filter.status = status;
  if (priority && priority !== 'all') filter.priority = priority;
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [
      { ticketId: rx },
      { subject: rx },
      { requester: rx },
      { organization: rx },
      { assignee: rx },
    ];
  }

  const [
    allTicketsRaw,
    filteredTicketsRaw,
    adminUsers,
  ] = await Promise.all([
    SupportTicket.find().sort({ createdAt: -1 }).lean(),
    SupportTicket.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
    User.find({ role: { $in: ['admin', 'super_admin'] }, status: 'active' })
      .select('name email')
      .lean(),
  ]);

  const total = allTicketsRaw.length;
  const openCount = allTicketsRaw.filter((t: any) => t.status === 'Open').length;
  const pendingCount = allTicketsRaw.filter((t: any) => t.status === 'Pending').length;
  const inProgressCount = allTicketsRaw.filter((t: any) => t.status === 'In Progress').length;
  const resolvedTickets = allTicketsRaw.filter((t: any) => t.status === 'Resolved');
  const resolvedCount = resolvedTickets.length;

  let slaMetCount = 0;
  let slaBreachedCount = 0;
  for (const t of allTicketsRaw) {
    const eff = computeEffectiveSla(t);
    if (eff === 'Met') slaMetCount += 1;
    else if (eff === 'SLA Breached') slaBreachedCount += 1;
  }

  const slaEvaluated = slaMetCount + slaBreachedCount;
  const slaMetPct = slaEvaluated > 0 ? `${((slaMetCount / slaEvaluated) * 100).toFixed(1)}%` : 'N/A';
  const slaBreachedPct =
    slaEvaluated > 0 ? `${((slaBreachedCount / slaEvaluated) * 100).toFixed(1)}%` : '0.0%';

  // Average first response or resolution duration in minutes
  const responseDurationsMs: number[] = [];
  for (const t of allTicketsRaw) {
    const end = t.firstRespondedAt || t.resolvedAt;
    if (end && t.createdAt) {
      responseDurationsMs.push(Math.max(0, new Date(end).getTime() - new Date(t.createdAt).getTime()));
    }
  }
  let avgResponseTime = 'N/A';
  if (responseDurationsMs.length > 0) {
    const avgMin = Math.round(responseDurationsMs.reduce((a, b) => a + b, 0) / responseDurationsMs.length / 60000);
    avgResponseTime = avgMin >= 60 ? `${Math.floor(avgMin / 60)}h ${avgMin % 60}m` : `${avgMin}m`;
  }

  const kpis = {
    totalTickets: { value: total.toLocaleString('en-US'), label: 'Total Tickets', change: 'In database', period: 'All time', positive: true },
    openTickets: { value: openCount.toLocaleString('en-US'), label: 'Open Tickets', change: percentLabel(openCount, total), period: 'Current', positive: openCount === 0 },
    pendingTickets: { value: (pendingCount + inProgressCount).toLocaleString('en-US'), label: 'Pending / In Progress', change: percentLabel(pendingCount + inProgressCount, total), period: 'Current', positive: true },
    resolvedTickets: { value: resolvedCount.toLocaleString('en-US'), label: 'Resolved Tickets', change: percentLabel(resolvedCount, total), period: 'All time', positive: true },
    slaMet: { value: slaMetPct, label: 'SLA Compliance', change: `${slaBreachedCount} breached`, period: `${slaEvaluated} evaluated`, positive: slaBreachedCount === 0 },
    avgResponseTime: { value: avgResponseTime, label: 'Avg. Response Time', change: `${responseDurationsMs.length} responded`, period: 'Measured', positive: true },
  };

  const statusDistribution = [
    { name: 'Open', value: openCount, percentage: percentLabel(openCount, total), color: '#06b6d4' },
    { name: 'Pending', value: pendingCount, percentage: percentLabel(pendingCount, total), color: '#f59e0b' },
    { name: 'In Progress', value: inProgressCount, percentage: percentLabel(inProgressCount, total), color: '#8b5cf6' },
    { name: 'Resolved', value: resolvedCount, percentage: percentLabel(resolvedCount, total), color: '#10b981' },
  ];

  const highCount = allTicketsRaw.filter((t: any) => t.priority === 'High').length;
  const medCount = allTicketsRaw.filter((t: any) => t.priority === 'Medium').length;
  const lowCount = allTicketsRaw.filter((t: any) => t.priority === 'Low').length;
  const priorityDistribution = [
    { name: 'High', count: highCount, percentage: percentLabel(highCount, total), color: '#ef4444' },
    { name: 'Medium', count: medCount, percentage: percentLabel(medCount, total), color: '#f59e0b' },
    { name: 'Low', count: lowCount, percentage: percentLabel(lowCount, total), color: '#10b981' },
  ];

  const categoryCounts = new Map<string, number>();
  for (const t of allTicketsRaw) {
    const cat = t.category || 'General';
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
  }
  const catColors = ['#06b6d4', '#3b82f6', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899'];
  const topCategories = Array.from(categoryCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count], idx) => ({
      name,
      count,
      percentage: percentLabel(count, total),
      color: catColors[idx % catColors.length],
    }));

  const slaOverview = {
    slaMetCount,
    slaMetPercent: slaMetPct,
    slaBreachedCount,
    slaBreachedPercent: slaBreachedPct,
    avgResponseTime,
    trend: `${slaEvaluated} tickets evaluated`,
  };

  const unassignedTickets = allTicketsRaw
    .filter((t: any) => (!t.assignee || t.assignee === 'Unassigned') && t.status !== 'Resolved')
    .slice(0, 10)
    .map((t: any) => ({
      id: String(t._id),
      ticketId: t.ticketId,
      subject: t.subject,
      org: t.organization || 'Individual',
      timeAgo: formatRelativeTime(t.createdAt),
      priority: t.priority,
    }));

  const supportAgents = adminUsers.map((u: any) => {
    const name = u.name || maskEmail(u.email) || 'Support Agent';
    const assigned = allTicketsRaw.filter(
      (t: any) => t.assignee === u.name || t.assignee === u.email
    );
    const agentResolved = assigned.filter((t: any) => computeEffectiveSla(t) === 'Met').length;
    const agentSlaTotal = assigned.filter((t: any) => computeEffectiveSla(t) !== 'In Progress').length;
    return {
      id: String(u._id),
      name,
      avatar: name
        .split(' ')
        .map((p: string) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      tickets: assigned.length,
      avgResponse: avgResponseTime,
      slaMet: agentSlaTotal > 0 ? `${Math.round((agentResolved / agentSlaTotal) * 100)}%` : 'N/A',
    };
  });

  return res.json({
    kpis,
    tickets: filteredTicketsRaw.map(serializeTicket),
    statusDistribution,
    priorityDistribution,
    topCategories,
    slaOverview,
    unassignedTickets,
    supportAgents,
  });
};

export const listTickets = async (req: Request, res: Response) => {
  const { status, priority, q, page = '1', limit = '20' } = req.query as Record<string, string | undefined>;
  const filter: Record<string, any> = {};
  if (status && status !== 'all') filter.status = status;
  if (priority && priority !== 'all') filter.priority = priority;
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ ticketId: rx }, { subject: rx }, { requester: rx }, { organization: rx }];
  }

  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const [docs, total] = await Promise.all([
    SupportTicket.find(filter)
      .sort({ createdAt: -1 })
      .skip((p - 1) * l)
      .limit(l)
      .lean(),
    SupportTicket.countDocuments(filter),
  ]);

  return res.json({
    data: docs.map(serializeTicket),
    meta: { page: p, limit: l, total, totalPages: Math.max(1, Math.ceil(total / l)) },
  });
};

const createTicketSchema = z.object({
  subject: z.string().trim().min(2, 'Subject is required').max(200),
  description: z.string().trim().max(4000).optional(),
  organization: z.string().trim().max(150).optional(),
  requester: z.string().trim().min(1, 'Requester is required').max(120),
  requesterEmail: z.string().trim().email().optional(),
  priority: z.enum(['High', 'Medium', 'Low']).default('Medium'),
  assignee: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
});

export const createTicket = async (req: Request, res: Response) => {
  const body = createTicketSchema.parse(req.body || {});
  const slaHours = SLA_HOURS_BY_PRIORITY[body.priority];
  const slaDueAt = new Date(Date.now() + slaHours * 60 * 60 * 1000);
  const ticketId = `#TK-${Date.now().toString().slice(-6)}`;

  const created = await SupportTicket.create({
    ticketId,
    subject: body.subject,
    description: body.description || '',
    organization: body.organization || 'Individual',
    requester: body.requester,
    requesterEmail: body.requesterEmail,
    priority: body.priority,
    status: 'Open',
    sla: 'In Progress',
    slaDueAt,
    assignee: body.assignee || 'Unassigned',
    category: body.category || 'General',
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'support.ticket_created',
    resource: 'support_ticket',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { ticketId: created.ticketId, priority: created.priority, category: created.category },
  });

  return res.status(201).json({
    message: 'Ticket created successfully',
    ticket: serializeTicket(created.toObject()),
  });
};

const updateTicketSchema = z.object({
  subject: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  priority: z.enum(['High', 'Medium', 'Low']).optional(),
  status: z.enum(['Open', 'Pending', 'In Progress', 'Resolved']).optional(),
  assignee: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
});

export const updateTicket = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid ticket ID.' } });
  }

  const body = updateTicketSchema.parse(req.body || {});
  const ticket = await SupportTicket.findById(id);
  if (!ticket) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Support ticket not found.' } });
  }

  if (body.subject !== undefined) ticket.subject = body.subject;
  if (body.description !== undefined) ticket.description = body.description;
  if (body.priority !== undefined) ticket.priority = body.priority;
  if (body.category !== undefined) ticket.category = body.category;

  if (body.assignee !== undefined) {
    ticket.assignee = body.assignee;
    if (body.assignee !== 'Unassigned' && !ticket.firstRespondedAt) {
      ticket.firstRespondedAt = new Date();
    }
  }

  if (body.status !== undefined) {
    ticket.status = body.status;
    if (body.status !== 'Open' && !ticket.firstRespondedAt) {
      ticket.firstRespondedAt = new Date();
    }
    if (body.status === 'Resolved') {
      ticket.resolvedAt = new Date();
      ticket.sla =
        ticket.slaDueAt && ticket.resolvedAt > ticket.slaDueAt ? 'SLA Breached' : 'Met';
    } else {
      ticket.resolvedAt = null;
      ticket.sla =
        ticket.slaDueAt && new Date() > ticket.slaDueAt ? 'SLA Breached' : 'In Progress';
    }
  }

  await ticket.save();

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'support.ticket_updated',
    resource: 'support_ticket',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: body,
  });

  return res.json({
    message: 'Ticket updated successfully',
    ticket: serializeTicket(ticket.toObject()),
  });
};

export const deleteTicket = async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Invalid ticket ID.' } });
  }

  const doc = await SupportTicket.findByIdAndDelete(id);
  if (!doc) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Support ticket not found.' } });
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'support.ticket_deleted',
    resource: 'support_ticket',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { ticketId: doc.ticketId, subject: doc.subject },
  });

  return res.json({ data: { success: true }, message: 'Ticket deleted successfully' });
};
