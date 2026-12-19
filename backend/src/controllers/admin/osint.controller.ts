import { Request, Response } from 'express';
import { z } from 'zod';
import { VerificationRequest } from '../../models/VerificationRequest';
import { LewUser } from '../../models/LewUser';
import { OsintCategory } from '../../models/OsintCategory';
import { User } from '../../models/User';
import { Subscription } from '../../models/Subscription';
import { IntelFinding } from '../../models/IntelFinding';
import { SearchHistory } from '../../models/SearchHistory';
import { DomainSearchHistory } from '../../models/DomainSearchHistory';
import { AuditLog } from '../../models/AuditLog';
import { writeAuditSafe, actorFromRequest, ipFromRequest } from '../../utils/audit';
import { escapeRegex, formatRelativeTime, percentLabel } from '../../utils/listQuery';
import { maskEmail, maskIdProof } from '../../utils/adminMasking';

function serializeVerificationRequest(doc: any) {
  const plain = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...plain,
    email: maskEmail(plain.email),
    idProofNumber: plain.idProofNumber ? maskIdProof(plain.idProofNumber) : undefined,
  };
}

function serializeLewUser(doc: any) {
  const plain = typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...plain,
    email: maskEmail(plain.email),
    idProofNumber: plain.idProofNumber ? maskIdProof(plain.idProofNumber) : undefined,
  };
}

export async function getOsintDashboardSummary(_req: Request, res: Response): Promise<void> {
  const [
    totalUsers,
    pendingRequests,
    pendingCount,
    lewVerified,
    lewPending,
    lewRejected,
    lewSuspended,
    activeSubscriptions,
    intelFindingsCount,
    emailSearchesCount,
    domainSearchesCount,
    findingsByCat,
    recentFindings,
    recentAudits,
  ] = await Promise.all([
    User.countDocuments(),
    VerificationRequest.find({ status: 'pending' }).sort({ createdAt: -1 }).limit(10).lean(),
    VerificationRequest.countDocuments({ status: 'pending' }),
    LewUser.countDocuments({ status: 'verified' }),
    LewUser.countDocuments({ status: 'pending' }),
    LewUser.countDocuments({ status: 'rejected' }),
    LewUser.countDocuments({ status: 'suspended' }),
    Subscription.countDocuments({ status: { $in: ['active', 'trialing'] } }),
    IntelFinding.countDocuments(),
    SearchHistory.countDocuments(),
    DomainSearchHistory.countDocuments(),
    IntelFinding.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
    IntelFinding.find().sort({ detectedAt: -1 }).limit(50).select('detectedAt createdAt').lean(),
    AuditLog.find({ action: /^(osint|lew|verification)/i })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
  ]);

  const lewTotal = lewVerified + lewPending + lewRejected + lewSuspended;
  const totalInvestigations = intelFindingsCount + emailSearchesCount + domainSearchesCount;

  const kpis = {
    totalUsers,
    totalUsersChange: 'Registered accounts',
    lewVerifiedUsers: lewVerified,
    lewVerifiedUsersChange: `${lewTotal} total LEW users`,
    pendingVerifications: pendingCount,
    activeSubscriptions,
    activeSubscriptionsChange: 'Active & trialing',
    totalInvestigations,
    totalInvestigationsChange: `${intelFindingsCount} OSINT findings`,
    systemHealth: 'Operational',
  };

  const lewOverview = {
    total: lewTotal,
    breakdown: [
      { name: 'Approved', value: lewVerified, percent: percentLabel(lewVerified, lewTotal), color: '#10b981' },
      { name: 'Pending', value: lewPending, percent: percentLabel(lewPending, lewTotal), color: '#f59e0b' },
      { name: 'Rejected', value: lewRejected, percent: percentLabel(lewRejected, lewTotal), color: '#f43f5e' },
      { name: 'Suspended', value: lewSuspended, percent: percentLabel(lewSuspended, lewTotal), color: '#64748b' },
    ],
  };

  const trendMap = new Map<string, number>();
  for (const f of recentFindings) {
    const label = new Date(f.detectedAt || f.createdAt).toLocaleDateString('en-US', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    });
    trendMap.set(label, (trendMap.get(label) || 0) + 1);
  }
  const usageTrend = Array.from(trendMap.entries())
    .reverse()
    .map(([day, investigations]) => ({ day, investigations }));

  const catCounts = new Map<string, number>();
  for (const r of findingsByCat) catCounts.set(String(r._id), Number(r.count || 0));
  const rawIntelRows = [
    { name: 'Email Exposure Searches', count: emailSearchesCount },
    { name: 'Domain Infrastructure Checks', count: domainSearchesCount },
    { name: 'Dark Web & Breach Catalog Intel', count: catCounts.get('dark_web') || 0 },
    { name: 'Paste & Brand Mentions', count: (catCounts.get('paste') || 0) + (catCounts.get('brand_keyword') || 0) },
    { name: 'OSINT Infrastructure & Certs', count: catCounts.get('osint') || 0 },
  ];
  const maxIntelCount = Math.max(1, ...rawIntelRows.map((r) => r.count));
  const topIntel = rawIntelRows.map((r) => ({
    name: r.name,
    count: r.count,
    percent: `${Math.round((r.count / maxIntelCount) * 100)}%`,
  }));

  const lewPlanAgg = await LewUser.aggregate([
    { $match: { status: 'verified' } },
    { $group: { _id: '$subscriptionPlan', active: { $sum: 1 } } },
  ]);
  const planColors: Record<string, string> = {
    'LEW Basic': 'bg-blue-500',
    'LEW Professional': 'bg-purple-500',
    'LEW Enterprise': 'bg-emerald-500',
  };
  const subscriptionsOverview = lewPlanAgg.map((row: any) => ({
    plan: row._id || 'Standard',
    active: Number(row.active || 0),
    change: percentLabel(Number(row.active || 0), Math.max(1, lewVerified)),
    color: planColors[row._id] || 'bg-indigo-500',
  }));

  const recentActivities = recentAudits.map((a: any) => ({
    id: String(a._id),
    title: a.action,
    detail: `${a.resource}${a.resourceId ? ` (${a.resourceId})` : ''} by ${a.actor?.email ? maskEmail(a.actor.email) : 'admin'}`,
    time: formatRelativeTime(a.createdAt),
    type: a.action.includes('approve') ? 'approved' : a.action.includes('reject') ? 'alert' : 'user',
  }));

  res.json({
    data: {
      kpis,
      pendingRequests: pendingRequests.map(serializeVerificationRequest),
      lewOverview,
      usageTrend,
      topIntel,
      subscriptionsOverview,
      recentActivities,
    },
  });
}

export async function listVerificationRequests(req: Request, res: Response): Promise<void> {
  const { status, q } = req.query as Record<string, string | undefined>;

  const filter: Record<string, any> = {};
  if (status && status !== 'all') {
    filter.status = status;
  }
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { organization: rx }];
  }

  const requests = await VerificationRequest.find(filter).sort({ createdAt: -1 }).lean();
  res.json({ data: requests.map(serializeVerificationRequest) });
}

export async function approveVerificationRequest(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const doc = await VerificationRequest.findByIdAndUpdate(
    id,
    { status: 'approved', reviewedAt: new Date(), reviewedBy: req.user?.email || 'admin' },
    { new: true }
  );

  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Verification request not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'verification.approved',
    resource: 'verification_request',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { email: maskEmail(doc.email), organization: doc.organization },
  });

  res.json({ data: serializeVerificationRequest(doc), message: 'Verification approved' });
}

const rejectRequestSchema = z.object({
  notes: z.string().trim().max(500).optional(),
});

export async function rejectVerificationRequest(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const { notes } = rejectRequestSchema.parse(req.body || {});
  const doc = await VerificationRequest.findByIdAndUpdate(
    id,
    { status: 'rejected', notes, reviewedAt: new Date(), reviewedBy: req.user?.email || 'admin' },
    { new: true }
  );

  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Verification request not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'verification.rejected',
    resource: 'verification_request',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { email: maskEmail(doc.email), organization: doc.organization, notes },
  });

  res.json({ data: serializeVerificationRequest(doc), message: 'Verification rejected' });
}

// ─── LEW Users Management ────────────────────────────────────────────────────

export async function listLewUsers(req: Request, res: Response): Promise<void> {
  const {
    q,
    status,
    tab,
    plan,
    organization,
    designation,
    page = '1',
    limit = '10',
  } = req.query as Record<string, string | undefined>;

  const filter: Record<string, any> = {};

  const effectiveStatus = tab && tab !== 'all' ? tab : status;
  if (effectiveStatus && effectiveStatus !== 'all') {
    filter.status = effectiveStatus;
  }

  if (plan && plan !== 'all') {
    filter.subscriptionPlan = plan;
  }

  if (organization && organization !== 'all') {
    filter.organization = { $regex: new RegExp(escapeRegex(organization), 'i') };
  }

  if (designation && designation !== 'all') {
    filter.designation = { $regex: new RegExp(escapeRegex(designation), 'i') };
  }

  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [
      { name: rx },
      { email: rx },
      { organization: rx },
      { designation: rx },
      { lewId: rx },
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (pageNum - 1) * limitNum;

  const [users, total] = await Promise.all([
    LewUser.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    LewUser.countDocuments(filter),
  ]);

  res.json({
    data: users.map(serializeLewUser),
    meta: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  });
}

export async function getLewUsersSummary(_req: Request, res: Response): Promise<void> {
  const [totalUsers, verifiedUsers, pendingUsers, rejectedUsers, suspendedUsers] = await Promise.all([
    LewUser.countDocuments(),
    LewUser.countDocuments({ status: 'verified' }),
    LewUser.countDocuments({ status: 'pending' }),
    LewUser.countDocuments({ status: 'rejected' }),
    LewUser.countDocuments({ status: 'suspended' }),
  ]);

  res.json({
    data: {
      totalUsers,
      verifiedUsers,
      pendingUsers,
      rejectedUsers,
      suspendedUsers,
    },
  });
}

const createLewUserSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required'),
  organization: z.string().trim().min(1, 'Organization is required').max(150),
  designation: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  subscriptionPlan: z.string().trim().max(80).optional(),
  status: z.enum(['verified', 'pending', 'rejected', 'suspended']).optional(),
});

export async function createLewUser(req: Request, res: Response): Promise<void> {
  const body = createLewUserSchema.parse(req.body || {});
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const initial = body.name
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const statusVal = body.status || 'verified';
  const created = await LewUser.create({
    lewId: `LEW-${new Date().getUTCFullYear()}-${String(Date.now()).slice(-2)}${randomNum}`,
    name: body.name,
    email: body.email.toLowerCase(),
    organization: body.organization,
    designation: body.designation || 'Cyber Analyst',
    department: body.department || 'Cyber Cell',
    subscriptionPlan: body.subscriptionPlan || 'LEW Professional',
    status: statusVal,
    statusDetail: statusVal === 'pending' ? 'Under Review' : statusVal === 'verified' ? 'Active' : statusVal,
    joinedOn: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    lastActive: 'Just now',
    avatarText: initial || 'LU',
    avatarBg: 'bg-purple-500/20 text-purple-400 border border-purple-500/30',
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'lew_user.created',
    resource: 'lew_user',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { lewId: created.lewId, organization: created.organization, status: created.status },
  });

  res.status(201).json({ data: serializeLewUser(created) });
}

const updateLewUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  organization: z.string().trim().min(1).max(150).optional(),
  designation: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  subscriptionPlan: z.string().trim().max(80).optional(),
  status: z.enum(['verified', 'pending', 'rejected', 'suspended']).optional(),
  statusDetail: z.string().trim().max(120).optional(),
});

export async function updateLewUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const update = updateLewUserSchema.parse(req.body || {});

  const doc = await LewUser.findByIdAndUpdate(id, { $set: update }, { new: true });
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'LEW User not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'lew_user.updated',
    resource: 'lew_user',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: update.status ? 'high' : 'low',
    meta: update,
  });

  res.json({ data: serializeLewUser(doc) });
}

export async function deleteLewUser(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const doc = await LewUser.findByIdAndDelete(id);
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'LEW User not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'lew_user.deleted',
    resource: 'lew_user',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'high',
    meta: { lewId: doc.lewId, organization: doc.organization },
  });

  res.json({ data: { success: true } });
}

// ─── OSINT Categories Management ─────────────────────────────────────────────

export async function listOsintCategories(req: Request, res: Response): Promise<void> {
  const { q, status, visibility } = req.query as Record<string, string | undefined>;
  const filter: Record<string, any> = {};

  if (status && status !== 'all') {
    filter.status = status;
  }
  if (visibility && visibility !== 'all') {
    filter.visibility = visibility;
  }
  if (q && q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: rx }, { description: rx }];
  }

  const categories = await OsintCategory.find(filter).sort({ sortOrder: 1 }).lean();
  res.json({ data: categories });
}

export async function getOsintCategoriesSummary(_req: Request, res: Response): Promise<void> {
  const [totalCategories, activeCategories, hiddenCategories, toolsAgg] = await Promise.all([
    OsintCategory.countDocuments(),
    OsintCategory.countDocuments({ status: 'active' }),
    OsintCategory.countDocuments({ visibility: 'hidden_from_lew' }),
    OsintCategory.aggregate([{ $group: { _id: null, total: { $sum: '$toolsCount' } } }]),
  ]);

  res.json({
    data: {
      totalCategories,
      activeCategories,
      hiddenCategories,
      totalTools: Number(toolsAgg[0]?.total || 0),
    },
  });
}

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  description: z.string().trim().min(1, 'Description is required').max(500),
  toolsCount: z.coerce.number().int().min(0).max(500).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  visibility: z.enum(['visible_to_lew', 'hidden_from_lew']).optional(),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
});

export async function createOsintCategory(req: Request, res: Response): Promise<void> {
  const body = createCategorySchema.parse(req.body || {});
  const count = await OsintCategory.countDocuments();
  const created = await OsintCategory.create({
    name: body.name,
    description: body.description,
    toolsCount: body.toolsCount ?? 0,
    status: body.status || 'active',
    visibility: body.visibility || 'visible_to_lew',
    sortOrder: body.sortOrder ?? count + 1,
  });

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'osint_category.created',
    resource: 'osint_category',
    resourceId: String(created._id),
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: { name: created.name, status: created.status },
  });

  res.status(201).json({ data: serializeLewUser(created) });
}

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().min(1).max(500).optional(),
  toolsCount: z.coerce.number().int().min(0).max(500).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  visibility: z.enum(['visible_to_lew', 'hidden_from_lew']).optional(),
  sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
});

export async function updateOsintCategory(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const update = updateCategorySchema.parse(req.body || {});

  const doc = await OsintCategory.findByIdAndUpdate(id, { $set: update }, { new: true });
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Category not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'osint_category.updated',
    resource: 'osint_category',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'low',
    meta: update,
  });

  res.json({ data: serializeLewUser(doc) });
}

export async function deleteOsintCategory(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const doc = await OsintCategory.findByIdAndDelete(id);
  if (!doc) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Category not found' } });
    return;
  }

  await writeAuditSafe({
    actor: actorFromRequest(req),
    action: 'osint_category.deleted',
    resource: 'osint_category',
    resourceId: id,
    ip: ipFromRequest(req),
    riskLevel: 'medium',
    meta: { name: doc.name },
  });

  res.json({ data: { success: true } });
}
