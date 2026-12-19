import { Request, Response } from 'express';
import { z } from 'zod';
import { Announcement } from '../../models/Announcement';
import { User } from '../../models/User';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { escapeRegex, formatRelativeTime, percentLabel } from '../../utils/listQuery';
import { maskEmail } from '../../utils/adminMasking';

function serializeAnnouncement(doc: any) {
  const plain = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  if (plain.author && typeof plain.author === 'object' && plain.author.email) {
    plain.author = {
      ...plain.author,
      email: maskEmail(plain.author.email),
    };
  }
  return plain;
}

export async function listAnnouncements(req: Request, res: Response): Promise<void> {
  const {
    q,
    status,
    audience,
    channel,
    page = '1',
    limit = '10',
  } = req.query as Record<string, string | undefined>;

  const filter: Record<string, any> = {};

  if (status && status !== 'all') {
    filter.status = status;
  }
  if (audience && audience !== 'all') {
    filter.audience = { $regex: new RegExp(escapeRegex(audience), 'i') };
  }
  if (channel && channel !== 'all') {
    filter.channels = channel;
  }
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ title: rx }, { content: rx }, { audience: rx }];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (pageNum - 1) * limitNum;

  const [announcements, total] = await Promise.all([
    Announcement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    Announcement.countDocuments(filter),
  ]);

  res.json({
    data: announcements.map(serializeAnnouncement),
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
}

export async function getAnnouncementsSummary(_req: Request, res: Response): Promise<void> {
  const [totalAnnouncements, sent, scheduled, drafts, archived, allDocs, totalUsers] = await Promise.all([
    Announcement.countDocuments(),
    Announcement.countDocuments({ status: 'sent' }),
    Announcement.countDocuments({ status: 'scheduled' }),
    Announcement.countDocuments({ status: 'draft' }),
    Announcement.countDocuments({ status: 'archived' }),
    Announcement.find().sort({ createdAt: -1 }).limit(50).lean(),
    User.countDocuments({ status: 'active' }),
  ]);

  const overview = { sent, scheduled, drafts, archived };

  const channelDefs = [
    { key: 'email', name: 'Email', letter: 'E', color: '#ec4899', barColor: 'bg-pink-500' },
    { key: 'in_app', name: 'In-App Notification', letter: 'N', color: '#3b82f6', barColor: 'bg-blue-500' },
    { key: 'sms', name: 'SMS', letter: 'S', color: '#10b981', barColor: 'bg-emerald-500' },
    { key: 'push', name: 'Push Notification', letter: 'P', color: '#f97316', barColor: 'bg-orange-500' },
  ];

  const channelsUsed = channelDefs.map((ch) => {
    const count = allDocs.filter((d: any) => Array.isArray(d.channels) && d.channels.includes(ch.key)).length;
    return {
      ...ch,
      count,
      percent: percentLabel(count, totalAnnouncements),
    };
  });

  const upcoming = allDocs
    .filter((d: any) => d.status === 'scheduled' && d.scheduledFor)
    .slice(0, 5)
    .map((d: any) => {
      const dt = new Date(d.scheduledFor);
      return {
        month: dt.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
        day: String(dt.getDate()).padStart(2, '0'),
        title: d.title,
        time: dt.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        status: 'Scheduled',
      };
    });

  const recentActivity = allDocs.slice(0, 5).map((d: any) => ({
    author: d.author?.name || (d.author?.email ? maskEmail(d.author.email) : 'Administrator'),
    action: `${d.status === 'sent' ? 'published' : 'created'} "${d.title}"`,
    time: formatRelativeTime(d.updatedAt || d.createdAt),
    badge: d.letterBadge || 'A',
    badgeBg: d.badgeBg || 'bg-purple-500/20 text-purple-400',
  }));

  const sentDocs = allDocs.filter((d: any) => d.status === 'sent');
  const avgReadRate =
    sentDocs.length > 0
      ? Math.round((sentDocs.reduce((acc: number, d: any) => acc + Number(d.readRate || 0), 0) / sentDocs.length) * 10) / 10
      : 0;

  res.json({
    data: {
      totalAnnouncements,
      sentAnnouncements: sent,
      totalRecipients: totalUsers,
      readRate: avgReadRate,
      scheduled,
      drafts,
      overview,
      channelsUsed,
      upcoming,
      recentActivity,
    },
  });
}

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  content: z.string().trim().min(1, 'Content is required').max(5000),
  audience: z.string().trim().max(100).optional(),
  channels: z.array(z.string().trim()).min(1).optional(),
  status: z.enum(['draft', 'scheduled', 'sent', 'archived']).optional(),
  scheduledFor: z.string().optional(),
});

export async function createAnnouncement(req: Request, res: Response): Promise<void> {
  const body = createAnnouncementSchema.parse(req.body || {});
  const status = body.status || 'draft';

  let audienceCount = await User.countDocuments({ status: 'active' });
  if (body.audience === 'Admins & Managers') {
    audienceCount = await User.countDocuments({ role: { $in: ['admin', 'super_admin'] }, status: 'active' });
  }

  const initial = (body.title[0] || 'A').toUpperCase();
  const created = await Announcement.create({
    title: body.title,
    content: body.content,
    audience: body.audience || 'All Users',
    audienceCount,
    channels: body.channels || ['in_app'],
    status,
    scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : undefined,
    sentAt: status === 'sent' ? new Date() : undefined,
    author: {
      id: req.user?.userId,
      name: req.user?.email?.split('@')[0] || 'Administrator',
      email: req.user?.email || 'admin@breachradar.local',
    },
    letterBadge: initial,
    badgeBg: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'announcement.created',
    resource: 'announcement',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: status === 'sent' ? 'medium' : 'low',
    meta: { title: created.title, status: created.status, audience: created.audience },
  });

  res.status(201).json({ data: serializeAnnouncement(created) });
}

const updateAnnouncementSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().trim().min(1).max(5000).optional(),
  audience: z.string().trim().max(100).optional(),
  channels: z.array(z.string().trim()).optional(),
  status: z.enum(['draft', 'scheduled', 'sent', 'archived']).optional(),
  scheduledFor: z.string().optional(),
});

export async function updateAnnouncement(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const body = updateAnnouncementSchema.parse(req.body || {});

  const updatePayload: Record<string, any> = { ...body };
  if (body.status === 'sent') updatePayload.sentAt = new Date();
  if (body.scheduledFor) updatePayload.scheduledFor = new Date(body.scheduledFor);

  const doc = await Announcement.findByIdAndUpdate(id, { $set: updatePayload }, { new: true });
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Announcement not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'announcement.updated',
    resource: 'announcement',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: body,
  });

  res.json({ data: serializeAnnouncement(doc) });
}

export async function deleteAnnouncement(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const doc = await Announcement.findByIdAndDelete(id);
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Announcement not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'announcement.deleted',
    resource: 'announcement',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { title: doc.title },
  });

  res.json({ data: { success: true } });
}
