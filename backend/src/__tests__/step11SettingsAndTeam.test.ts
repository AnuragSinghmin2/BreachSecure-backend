import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../app';
import { generateAccessToken, generateRefreshToken, hashToken } from '../utils/jwt';
import { hashPassword } from '../utils/password';
import { User } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Invitation } from '../models/Invitation';
import { WatchlistItem } from '../models/WatchlistItem';
import { Alert } from '../models/Alert';
import { Scan } from '../models/Scan';
import { SearchHistory } from '../models/SearchHistory';
import { Domain } from '../models/Domain';
import { DomainSearchHistory } from '../models/DomainSearchHistory';
import { Report } from '../models/Report';
import { Integration } from '../models/Integration';
import { DeliveryLog } from '../models/DeliveryLog';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { PasswordAudit } from '../models/PasswordAudit';
import { Subscription } from '../models/Subscription';
import { Workspace } from '../models/Workspace';
import { BillingInvoice } from '../models/BillingInvoice';
import { organizationService } from '../services/organization.service';
import { entitlementsService } from '../services/entitlements.service';
import { emailService } from '../services/email.service';
import { dashboardService } from '../services/dashboard.service';
import { hashInviteToken } from '../services/team.service';

jest.mock('../models/AuditLog', () => ({
  AuditLog: { create: jest.fn().mockResolvedValue({}) },
}));

describe('Step 11 — Settings & Team Management APIs', () => {
  const app = createApp();
  const ownerId = new Types.ObjectId();
  const inviteeId = new Types.ObjectId();
  const orgId = new Types.ObjectId();
  const personalOrgId = new Types.ObjectId();

  let passwordHashStr = '';
  let usersStore: any[] = [];
  let refreshStore: any[] = [];
  let membersStore: any[] = [];
  let invitationsStore: any[] = [];
  let seatLimitForOrg = 1;

  const ownerAccessToken = generateAccessToken({
    userId: ownerId.toString(),
    email: 'alice@company.io',
    role: 'user',
  });
  const inviteeAccessToken = generateAccessToken({
    userId: inviteeId.toString(),
    email: 'bob@company.io',
    role: 'user',
  });

  const currentRefreshJwt = generateRefreshToken({
    userId: ownerId.toString(),
    email: 'alice@company.io',
    role: 'user',
  });

  beforeAll(async () => {
    passwordHashStr = await hashPassword('CurrentPass#123');
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    seatLimitForOrg = 1;

    const ownerUser: any = {
      _id: ownerId,
      name: 'Alice Owner',
      email: 'alice@company.io',
      passwordHash: passwordHashStr,
      emailVerified: true,
      role: 'user',
      status: 'active',
      signupPersona: 'security_professional',
      notificationsEnabled: true,
      notificationPreferences: {
        securityAdvisories: true,
        weeklyDigest: true,
        productUpdates: false,
        breachAlerts: true,
        scanCompleted: true,
        billingAlerts: true,
      },
      privacyPreferences: {
        shareUsageTelemetry: false,
        threatModelImprovements: false,
        personalizedAdvisories: true,
        emailHistoryRetentionDays: 90,
        domainHistoryRetentionDays: 90,
        reportRetentionDays: 180,
        activityRetentionDays: 365,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockResolvedValue(true),
      toJSON: function () {
        return {
          id: this._id.toString(),
          name: this.name,
          email: this.email,
          emailVerified: this.emailVerified,
          role: this.role,
          status: this.status,
          signupPersona: this.signupPersona,
          createdAt: this.createdAt.toISOString(),
          updatedAt: this.updatedAt.toISOString(),
        };
      },
    };

    const bobUser: any = {
      _id: inviteeId,
      name: 'Bob Analyst',
      email: 'bob@company.io',
      passwordHash: passwordHashStr,
      emailVerified: true,
      role: 'user',
      status: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
      save: jest.fn().mockResolvedValue(true),
      toJSON: function () {
        return {
          id: this._id.toString(),
          name: this.name,
          email: this.email,
          emailVerified: this.emailVerified,
          role: this.role,
          status: this.status,
          createdAt: this.createdAt.toISOString(),
          updatedAt: this.updatedAt.toISOString(),
        };
      },
    };

    usersStore = [ownerUser, bobUser];

    refreshStore = [
      {
        _id: new Types.ObjectId(),
        userId: ownerId,
        tokenHash: hashToken(currentRefreshJwt),
        createdByIp: '127.0.0.1',
        userAgent: 'Mozilla/5.0 Chrome/130.0',
        expiresAt: new Date(Date.now() + 86400 * 1000),
        createdAt: new Date(),
      },
      {
        _id: new Types.ObjectId(),
        userId: ownerId,
        tokenHash: hashToken('other-session-token'),
        createdByIp: '10.0.0.5',
        userAgent: 'Mozilla/5.0 Macintosh; Mac OS X Safari/17.0',
        expiresAt: new Date(Date.now() + 86400 * 1000),
        createdAt: new Date(),
      },
    ];

    membersStore = [
      {
        _id: new Types.ObjectId(),
        organizationId: orgId,
        userId: ownerId,
        role: 'owner',
        status: 'active',
        createdAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      },
      {
        _id: new Types.ObjectId(),
        organizationId: personalOrgId,
        userId: inviteeId,
        role: 'owner',
        status: 'active',
        createdAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      },
    ];

    invitationsStore = [];

    jest.spyOn(User, 'findById').mockImplementation(((id: any) => {
      const user = usersStore.find((u) => u._id.toString() === id.toString()) || null;
      return {
        select: jest.fn().mockResolvedValue(user),
        exec: jest.fn().mockResolvedValue(user),
        then: (resolve: any) => resolve(user),
      } as any;
    }) as any);

    jest.spyOn(User, 'findOne').mockImplementation(((query: any) => {
      const user = usersStore.find((u) => u.email === query.email) || null;
      return { exec: jest.fn().mockResolvedValue(user) } as any;
    }) as any);

    jest.spyOn(User, 'deleteOne').mockImplementation((async (query: any) => {
      usersStore = usersStore.filter((u) => u._id.toString() !== query._id.toString());
      return { deletedCount: 1 } as any;
    }) as any);

    jest.spyOn(RefreshToken, 'find').mockImplementation(((query: any) => ({
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockImplementation(async () =>
        refreshStore.filter(
          (t) => t.userId.toString() === query.userId.toString() && !t.revokedAt
        )
      ),
    })) as any);

    jest.spyOn(RefreshToken, 'findOneAndUpdate').mockImplementation((async (query: any, update: any) => {
      const idx = refreshStore.findIndex(
        (t) =>
          t._id.toString() === query._id.toString() &&
          t.userId.toString() === query.userId.toString() &&
          !t.revokedAt
      );
      if (idx === -1) return null;
      refreshStore[idx].revokedAt = update.revokedAt || new Date();
      return refreshStore[idx];
    }) as any);

    jest.spyOn(RefreshToken, 'updateMany').mockImplementation((async (query: any, update: any) => {
      let modified = 0;
      for (const t of refreshStore) {
        if (
          t.userId.toString() === query.userId.toString() &&
          !t.revokedAt &&
          (!query.tokenHash?.$ne || t.tokenHash !== query.tokenHash.$ne)
        ) {
          t.revokedAt = update.revokedAt || new Date();
          modified += 1;
        }
      }
      return { modifiedCount: modified } as any;
    }) as any);

    jest.spyOn(RefreshToken, 'deleteMany').mockResolvedValue({ deletedCount: 1 } as any);

    jest.spyOn(Organization, 'findById').mockImplementation(((id: any) => {
      const matches = id.toString() === orgId.toString() || id.toString() === personalOrgId.toString();
      const doc = matches
        ? {
            _id: new Types.ObjectId(id.toString()),
            name: id.toString() === orgId.toString() ? 'Alice Corp' : "Bob's Organization",
            slug: 'org-slug',
            ownerId: id.toString() === orgId.toString() ? ownerId : inviteeId,
            status: 'active',
            toJSON() {
              return { id: this._id.toString(), name: this.name, slug: this.slug, ownerId: this.ownerId.toString(), status: 'active' };
            },
          }
        : null;
      return { exec: jest.fn().mockResolvedValue(doc) } as any;
    }) as any);

    jest.spyOn(Organization, 'find').mockImplementation(((query: any) => ({
      exec: jest.fn().mockResolvedValue(
        query.ownerId.toString() === ownerId.toString() ? [{ _id: orgId, ownerId }] : []
      ),
    })) as any);
    jest.spyOn(Organization, 'deleteOne').mockResolvedValue({ deletedCount: 1 } as any);

    jest.spyOn(OrganizationMember, 'findOne').mockImplementation(((query: any) => {
      const m = membersStore.find(
        (x) =>
          (!query.userId || x.userId.toString() === query.userId.toString()) &&
          (!query.organizationId || x.organizationId.toString() === query.organizationId.toString()) &&
          (!query._id || x._id.toString() === query._id.toString()) &&
          (!query.status || x.status === query.status)
      );
      return {
        populate: jest.fn().mockReturnValue({
          exec: jest.fn().mockImplementation(async () => {
            if (!m) return null;
            const u = usersStore.find((usr) => usr._id.toString() === m.userId.toString());
            return { ...m, userId: u };
          }),
        }),
        exec: jest.fn().mockResolvedValue(m || null),
      } as any;
    }) as any);

    jest.spyOn(OrganizationMember, 'find').mockImplementation(((query: any) => ({
      populate: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        exec: jest.fn().mockImplementation(async () =>
          membersStore
            .filter((m) => m.organizationId.toString() === query.organizationId.toString())
            .map((m) => ({
              ...m,
              userId: usersStore.find((u) => u._id.toString() === m.userId.toString()),
            }))
        ),
      }),
      exec: jest.fn().mockImplementation(async () =>
        membersStore.filter(
          (m) =>
            (!query.userId || m.userId.toString() === query.userId.toString()) &&
            (!query.organizationId?.$ne || m.organizationId.toString() !== query.organizationId.$ne.toString())
        )
      ),
    })) as any);

    jest.spyOn(OrganizationMember, 'countDocuments').mockImplementation((async (query: any) => {
      return membersStore.filter((m) => {
        if (query.organizationId && m.organizationId.toString() !== query.organizationId.toString()) return false;
        if (query.userId?.$ne && m.userId.toString() === query.userId.$ne.toString()) return false;
        if (query.status && m.status !== query.status) return false;
        return true;
      }).length;
    }) as any);

    jest.spyOn(OrganizationMember, 'findOneAndUpdate').mockImplementation((async (query: any, update: any) => {
      let mem = membersStore.find(
        (m) =>
          m.organizationId.toString() === query.organizationId.toString() &&
          m.userId.toString() === query.userId.toString()
      );
      if (!mem) {
        mem = {
          _id: new Types.ObjectId(),
          organizationId: query.organizationId,
          userId: query.userId,
          role: update.$set.role,
          status: update.$set.status,
          createdAt: new Date(),
          save: jest.fn().mockResolvedValue(true),
        };
        membersStore.push(mem);
      } else {
        Object.assign(mem, update.$set);
      }
      return mem;
    }) as any);

    jest.spyOn(OrganizationMember, 'deleteOne').mockImplementation((async (query: any) => {
      membersStore = membersStore.filter((m) => m._id.toString() !== query._id.toString());
      return { deletedCount: 1 } as any;
    }) as any);
    jest.spyOn(OrganizationMember, 'deleteMany').mockResolvedValue({ deletedCount: 1 } as any);

    jest.spyOn(Invitation, 'find').mockImplementation((() => ({
      populate: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockImplementation(async () => [...invitationsStore]),
      }),
    })) as any);

    jest.spyOn(Invitation, 'findOne').mockImplementation(((query: any) => {
      const inv = invitationsStore.find((i) => {
        if (query._id && i._id.toString() !== query._id.toString()) return false;
        if (query.organizationId && i.organizationId.toString() !== query.organizationId.toString()) return false;
        if (query.email && i.email !== query.email) return false;
        if (query.status && i.status !== query.status) return false;
        if (query.token?.$in && !query.token.$in.includes(i.token)) return false;
        return true;
      });
      return { exec: jest.fn().mockResolvedValue(inv || null) } as any;
    }) as any);

    jest.spyOn(Invitation, 'countDocuments').mockImplementation((async (query: any) => {
      return invitationsStore.filter(
        (i) => i.organizationId.toString() === query.organizationId.toString() && i.status === query.status
      ).length;
    }) as any);

    jest.spyOn(Invitation, 'create').mockImplementation((async (data: any) => {
      const row = {
        ...data,
        _id: new Types.ObjectId(),
        createdAt: new Date(),
        save: jest.fn().mockResolvedValue(true),
      };
      invitationsStore.push(row);
      return row;
    }) as any);
    jest.spyOn(Invitation, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as any);

    jest.spyOn(emailService, 'sendTeamInvitationEmail').mockResolvedValue(true);
    jest.spyOn(dashboardService, 'clearCache').mockResolvedValue();

    jest.spyOn(entitlementsService, 'resolveForUser').mockImplementation(async () => ({
      organizationId: orgId.toString(),
      planId: 'plan-1',
      planName: seatLimitForOrg === 1 ? 'Free' : 'Starter',
      planSlug: seatLimitForOrg === 1 ? 'free' : 'starter',
      subscriptionStatus: 'active',
      billingCycle: 'monthly',
      cancelAtPeriodEnd: false,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 86400 * 1000),
      limits: {
        searches: 25,
        watchlistSize: 5,
        domains: 1,
        reports: 2,
        apiKeys: 2,
        apiDailyLimit: 100,
        apiRpmLimit: 20,
        integrations: 2,
        teamSeats: seatLimitForOrg,
        scans: 10,
      },
    }));

    jest.spyOn(organizationService, 'getOrganizationForUser').mockResolvedValue({
      _id: orgId,
      name: 'Alice Corp',
      slug: 'alice-corp',
      status: 'active',
    } as any);
    jest.spyOn(organizationService, 'getSubscriptionForOrg').mockResolvedValue(null as any);
    jest.spyOn(organizationService, 'createOrganization').mockResolvedValue({ _id: personalOrgId } as any);

    // Export / cascade mocks
    for (const M of [
      WatchlistItem,
      Alert,
      Scan,
      SearchHistory,
      DomainSearchHistory,
      Domain,
      Report,
      Integration,
      ApiKey,
      PasswordAudit,
      BillingInvoice,
    ] as any[]) {
      jest.spyOn(M, 'find').mockImplementation(() => ({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([]),
      }));
      if (M.deleteMany) {
        jest.spyOn(M, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
      }
    }
    jest.spyOn(DeliveryLog, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as any);
    jest.spyOn(ApiUsageDaily, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as any);
    jest.spyOn(Subscription, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as any);
    jest.spyOn(Workspace, 'deleteMany').mockResolvedValue({ deletedCount: 0 } as any);
  });

  it('loads settings with active sessions and updates profile, notifications, and privacy', async () => {
    const overviewRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .set('Cookie', [`refreshToken=${currentRefreshJwt}`]);

    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.sessions).toHaveLength(2);
    expect(overviewRes.body.data.sessions.some((s: any) => s.isCurrent)).toBe(true);

    const profileRes = await request(app)
      .patch('/api/v1/settings/profile')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ name: 'Alice Updated', signupPersona: 'business_owner' });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.user.name).toBe('Alice Updated');

    const notifRes = await request(app)
      .patch('/api/v1/settings/notifications')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ notificationsEnabled: false, weeklyDigest: false });
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.notificationsEnabled).toBe(false);
    expect(notifRes.body.data.notificationPreferences.weeklyDigest).toBe(false);

    const privacyRes = await request(app)
      .patch('/api/v1/settings/privacy')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ shareUsageTelemetry: true, emailHistoryRetentionDays: 30 });
    expect(privacyRes.status).toBe(200);
    expect(privacyRes.body.data.shareUsageTelemetry).toBe(true);
    expect(privacyRes.body.data.emailHistoryRetentionDays).toBe(30);
  });

  it('validates current password on change and revokes other active sessions', async () => {
    const badRes = await request(app)
      .post('/api/v1/settings/password')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ currentPassword: 'WrongPassword', newPassword: 'NewStrongPass#99' });
    expect(badRes.status).toBe(401);

    const okRes = await request(app)
      .post('/api/v1/settings/password')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .set('Cookie', [`refreshToken=${currentRefreshJwt}`])
      .send({ currentPassword: 'CurrentPass#123', newPassword: 'NewStrongPass#99' });

    expect(okRes.status).toBe(200);
    expect(okRes.body.data.revokedOtherSessions).toBe(1);
    const active = refreshStore.filter((t) => !t.revokedAt);
    expect(active).toHaveLength(1);
    expect(active[0].tokenHash).toBe(hashToken(currentRefreshJwt));
  });

  it('exports redacted user archive JSON and deletes account safely with password + DELETE confirmation', async () => {
    const exportRes = await request(app)
      .get('/api/v1/settings/export')
      .set('Authorization', `Bearer ${ownerAccessToken}`);
    expect(exportRes.status).toBe(200);
    const exported = JSON.parse(exportRes.text);
    expect(exported.account.email).toBe('alice@company.io');
    expect(exported.account.passwordHash).toBeUndefined();

    // Reject wrong confirmation text
    const badConfirm = await request(app)
      .post('/api/v1/settings/account/delete')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ currentPassword: 'CurrentPass#123', confirmationText: 'delete' });
    expect(badConfirm.status).toBe(400);

    // Succeed when password + DELETE match and no other team members remain
    const okDel = await request(app)
      .post('/api/v1/settings/account/delete')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ currentPassword: 'CurrentPass#123', confirmationText: 'DELETE' });
    expect(okDel.status).toBe(200);
    expect(usersStore.some((u) => u._id.equals(ownerId))).toBe(false);
  });

  it('enforces team seat limits, hashes invite tokens, handles role updates, and prevents owner removal', async () => {
    // Free tier (seatLimit=1) blocks inviting second member
    const blockedInvite = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ email: 'bob@company.io', role: 'analyst' });
    expect(blockedInvite.status).toBe(403);

    // Upgrade to Starter (seatLimit=3)
    seatLimitForOrg = 3;
    const inviteRes = await request(app)
      .post('/api/v1/team/invitations')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ email: 'bob@company.io', role: 'analyst' });

    expect(inviteRes.status).toBe(201);
    const rawToken = inviteRes.body.data.devInviteToken;
    expect(typeof rawToken).toBe('string');
    // Token stored in DB must be hashed (never plaintext)
    expect(invitationsStore[0].token).toBe(hashInviteToken(rawToken));
    expect(invitationsStore[0].token).not.toBe(rawToken);

    // Wrong user cannot accept Bob's invitation
    const wrongAccept = await request(app)
      .post('/api/v1/team/invitations/accept')
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ token: rawToken });
    expect(wrongAccept.status).toBe(403);

    // Bob accepts invitation and joins Alice Corp
    const acceptRes = await request(app)
      .post('/api/v1/team/invitations/accept')
      .set('Authorization', `Bearer ${inviteeAccessToken}`)
      .send({ token: rawToken });
    expect(acceptRes.status).toBe(200);
    expect(invitationsStore[0].status).toBe('accepted');

    const bobMembership = membersStore.find(
      (m) => m.organizationId.equals(orgId) && m.userId.equals(inviteeId)
    );
    expect(bobMembership).toBeDefined();
    expect(bobMembership.role).toBe('analyst');

    // Non-admin Bob cannot update roles
    const forbiddenRoleRes = await request(app)
      .patch(`/api/v1/team/members/${bobMembership._id.toString()}`)
      .set('Authorization', `Bearer ${inviteeAccessToken}`)
      .send({ role: 'admin' });
    expect(forbiddenRoleRes.status).toBe(403);

    // Owner updates Bob's role to member
    const promoteRes = await request(app)
      .patch(`/api/v1/team/members/${bobMembership._id.toString()}`)
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ role: 'member' });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.member.role).toBe('member');

    // Owner cannot remove owner
    const ownerMem = membersStore.find((m) => m.userId.equals(ownerId) && m.organizationId.equals(orgId));
    const ownerRemoveRes = await request(app)
      .delete(`/api/v1/team/members/${ownerMem._id.toString()}`)
      .set('Authorization', `Bearer ${ownerAccessToken}`);
    expect(ownerRemoveRes.status).toBe(403);

    // Owner removes Bob cleanly
    const removeBobRes = await request(app)
      .delete(`/api/v1/team/members/${bobMembership._id.toString()}`)
      .set('Authorization', `Bearer ${ownerAccessToken}`);
    expect(removeBobRes.status).toBe(200);
    expect(membersStore.some((m) => m.organizationId.equals(orgId) && m.userId.equals(inviteeId))).toBe(false);
  });
});
