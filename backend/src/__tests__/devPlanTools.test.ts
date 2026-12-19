import { Types } from 'mongoose';
import {
  assertDevOnlyEnvironment,
  normalizePlanInput,
  parseDevResetQuotaArgs,
  parseDevSetPlanArgs,
  resolveEffectiveLimitsForPlan,
  runDevResetQuota,
  runDevSetPlan,
} from '../utils/devPlanTools';
import { User } from '../models/User';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { SearchHistory } from '../models/SearchHistory';
import { Scan } from '../models/Scan';
import { Report } from '../models/Report';
import { ApiKey } from '../models/ApiKey';
import { ApiUsageDaily } from '../models/ApiUsageDaily';
import { organizationService } from '../services/organization.service';
import { dashboardService } from '../services/dashboard.service';
import { storageService } from '../services/storage.service';
import { writeAudit } from '../utils/audit';
import { env } from '../config/env';

jest.mock('../models/User');
jest.mock('../models/SubscriptionPlan');
jest.mock('../models/Subscription');
jest.mock('../models/Organization');
jest.mock('../models/OrganizationMember');
jest.mock('../models/SearchHistory');
jest.mock('../models/Scan');
jest.mock('../models/Report');
jest.mock('../models/ApiKey');
jest.mock('../models/ApiUsageDaily');
jest.mock('../services/organization.service', () => ({
  organizationService: {
    getSubscriptionForOrg: jest.fn(),
    createOrganization: jest.fn(),
  },
}));
jest.mock('../services/dashboard.service', () => ({
  dashboardService: {
    clearCache: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../services/storage.service', () => ({
  storageService: {
    deleteFile: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../utils/audit', () => ({
  writeAudit: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../config/redis', () => ({
  getRedisClient: jest.fn().mockReturnValue(null),
}));

describe('Dev-only plan & quota tools', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalEnvIsProd = env.IS_PRODUCTION;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NODE_ENV = 'development';
    Object.assign(env, { IS_PRODUCTION: false });
  });

  afterAll(() => {
    process.env.NODE_ENV = originalNodeEnv;
    Object.assign(env, { IS_PRODUCTION: originalEnvIsProd });
  });

  describe('Dev-only environment guard', () => {
    it('refuses to run in production even when --apply is set', async () => {
      process.env.NODE_ENV = 'production';
      Object.assign(env, { IS_PRODUCTION: true });

      expect(() => assertDevOnlyEnvironment()).toThrow(/production/i);

      await expect(
        runDevSetPlan({ email: 'alice@example.test', plan: 'pro', apply: true })
      ).rejects.toThrow(/production/i);

      await expect(
        runDevResetQuota({ email: 'alice@example.test', apply: true })
      ).rejects.toThrow(/production/i);

      expect(User.findOne).not.toHaveBeenCalled();
      expect(Subscription.findOneAndUpdate).not.toHaveBeenCalled();
      expect(SearchHistory.deleteMany).not.toHaveBeenCalled();
    });

    it('refuses when NODE_ENV is test, staging, or unset', () => {
      process.env.NODE_ENV = 'test';
      expect(() => assertDevOnlyEnvironment()).toThrow(/NODE_ENV=development/);

      process.env.NODE_ENV = 'staging';
      expect(() => assertDevOnlyEnvironment()).toThrow(/NODE_ENV=development/);

      delete process.env.NODE_ENV;
      expect(() => assertDevOnlyEnvironment()).toThrow(/NODE_ENV=development/);
    });

    it('allows execution only when NODE_ENV is development', () => {
      process.env.NODE_ENV = 'development';
      Object.assign(env, { IS_PRODUCTION: false });
      expect(() => assertDevOnlyEnvironment()).not.toThrow();
    });
  });

  describe('CLI argument parsing and plan mapping', () => {
    it('defaults to dry-run (apply=false) unless --apply is passed', () => {
      expect(parseDevSetPlanArgs(['--email', 'User@Example.COM', '--plan', 'pro'])).toEqual({
        email: 'user@example.com',
        plan: 'pro',
        apply: false,
      });

      expect(parseDevResetQuotaArgs(['--email=User@Example.COM'])).toEqual({
        email: 'user@example.com',
        apply: false,
      });

      expect(
        parseDevSetPlanArgs(['--', '--email', 'u@example.com', '--plan=enterprise', '--apply'])
      ).toEqual({
        email: 'u@example.com',
        plan: 'enterprise',
        apply: true,
      });
    });

    it('maps pro to professional canonical slug and rejects invalid plan names', () => {
      expect(normalizePlanInput('free').slug).toBe('free');
      expect(normalizePlanInput('starter').slug).toBe('starter');
      expect(normalizePlanInput('pro').slug).toBe('professional');
      expect(normalizePlanInput('enterprise').slug).toBe('enterprise');
      expect(() => normalizePlanInput('platinum')).toThrow(/free, starter, pro, enterprise/i);
    });

    it('rejects unknown flags cleanly', () => {
      expect(() =>
        parseDevSetPlanArgs(['--email', 'u@test.com', '--plan', 'pro', '--force'])
      ).toThrow(/Unknown option/i);
      expect(() =>
        parseDevResetQuotaArgs(['--email', 'u@test.com', '--allow-prod'])
      ).toThrow(/Unknown option/i);
    });
  });

  describe('dev:set-plan dry-run default and --apply', () => {
    const userId = new Types.ObjectId();
    const orgId = new Types.ObjectId();
    const subId = new Types.ObjectId();
    const freePlan = {
      _id: new Types.ObjectId(),
      name: 'Free',
      slug: 'free',
      domainLimit: 1,
      seatLimit: 1,
      scanLimit: 10,
      searchLimit: 25,
      monitoringLimit: 1,
      apiLimit: 0,
      reportLimit: 2,
    };
    const proPlan = {
      _id: new Types.ObjectId(),
      name: 'Professional',
      slug: 'professional',
      domainLimit: 20,
      seatLimit: 10,
      scanLimit: 500,
      searchLimit: 1000,
      monitoringLimit: 20,
      apiLimit: 5000,
      reportLimit: 50,
    };

    beforeEach(() => {
      (User.findOne as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            _id: userId,
            name: 'Alice Dev',
            email: 'alice@example.test',
            role: 'user',
            status: 'active',
          }),
        }),
      });
      (SubscriptionPlan.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(proPlan),
      });
      (OrganizationMember.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({ organizationId: orgId, userId, status: 'active' }),
      });
      (OrganizationMember.countDocuments as jest.Mock).mockResolvedValue(1);
      (Organization.findById as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: orgId, name: "Alice's Organization" }),
      });
      (organizationService.getSubscriptionForOrg as jest.Mock).mockResolvedValue({
        _id: subId,
        organizationId: orgId,
        status: 'active',
        planId: freePlan,
      });
    });

    it('dry-run returns old plan, new plan and limits without writing to Subscription or AuditLog', async () => {
      const result = await runDevSetPlan({
        email: 'alice@example.test',
        plan: 'pro',
        apply: false,
      });

      expect(result.dryRun).toBe(true);
      expect(result.applied).toBe(false);
      expect(result.auditLogged).toBe(false);
      expect(result.oldPlan?.slug).toBe('free');
      expect(result.newPlan.slug).toBe('professional');
      expect(result.newPlan.limits).toEqual({
        searches: 1000,
        watchlistSize: 20,
        domains: 20,
        reports: 50,
        apiKeys: 15,
        apiDailyLimit: 10000,
        apiRpmLimit: 300,
        integrations: 15,
        teamSeats: 10,
        scans: 500,
      });

      expect(Subscription.findOneAndUpdate).not.toHaveBeenCalled();
      expect(Subscription.create).not.toHaveBeenCalled();
      expect(dashboardService.clearCache).not.toHaveBeenCalled();
      expect(writeAudit).not.toHaveBeenCalled();
    });

    it('--apply updates only the target organization subscription and records an audit log', async () => {
      (Subscription.findOne as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: subId, organizationId: orgId, provider: 'free_tier' }),
      });
      (Subscription.findOneAndUpdate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: subId, organizationId: orgId, planId: proPlan._id }),
      });

      const result = await runDevSetPlan({
        email: 'alice@example.test',
        plan: 'pro',
        apply: true,
      });

      expect(result.applied).toBe(true);
      expect(result.dryRun).toBe(false);
      expect(result.auditLogged).toBe(true);
      expect(Subscription.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: subId, organizationId: orgId },
        expect.objectContaining({
          $set: expect.objectContaining({
            planId: proPlan._id,
            status: 'active',
          }),
        }),
        expect.any(Object)
      );
      expect(dashboardService.clearCache).toHaveBeenCalledWith(userId.toString());
      expect(writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'dev.subscription.set_plan',
          resource: 'subscription',
          meta: expect.objectContaining({
            targetUserId: userId.toString(),
            targetEmail: 'alice@example.test',
            previousPlanSlug: 'free',
            newPlanSlug: 'professional',
          }),
        })
      );
    });

    it('computes effective plan limits matching app runtime resolvers', () => {
      expect(resolveEffectiveLimitsForPlan(freePlan as any)).toEqual({
        searches: 25,
        watchlistSize: 5,
        domains: 1,
        reports: 2,
        apiKeys: 2,
        apiDailyLimit: 100,
        apiRpmLimit: 20,
        integrations: 2,
        teamSeats: 1,
        scans: 10,
      });
    });
  });

  describe('dev:reset-quota dry-run default and --apply', () => {
    const userId = new Types.ObjectId();

    beforeEach(() => {
      (User.findOne as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            _id: userId,
            name: 'Alice Dev',
            email: 'alice@example.test',
            role: 'user',
            status: 'active',
          }),
        }),
      });
      (SearchHistory.countDocuments as jest.Mock).mockResolvedValue(7);
      (Scan.countDocuments as jest.Mock).mockResolvedValue(3);
      (Report.find as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([
            { _id: new Types.ObjectId(), fileRef: 'rep-1.pdf' },
            { _id: new Types.ObjectId(), fileRef: 'rep-2.csv' },
          ]),
        }),
      });
      (ApiUsageDaily.find as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([
            { _id: new Types.ObjectId(), requestsCount: 12 },
            { _id: new Types.ObjectId(), requestsCount: 8 },
          ]),
        }),
      });
      (ApiKey.find as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
      });
    });

    it('dry-run counts monthly usage strictly for that user without deleting anything or auditing', async () => {
      const result = await runDevResetQuota({ email: 'alice@example.test', apply: false });

      expect(result.dryRun).toBe(true);
      expect(result.applied).toBe(false);
      expect(result.auditLogged).toBe(false);
      expect(result.countsBefore).toEqual({
        searches: 7,
        scans: 3,
        reports: 2,
        apiUsageRows: 2,
        apiRequestsTotal: 20,
      });

      expect(SearchHistory.deleteMany).not.toHaveBeenCalled();
      expect(Scan.deleteMany).not.toHaveBeenCalled();
      expect(Report.deleteMany).not.toHaveBeenCalled();
      expect(ApiUsageDaily.deleteMany).not.toHaveBeenCalled();
      expect(storageService.deleteFile).not.toHaveBeenCalled();
      expect(writeAudit).not.toHaveBeenCalled();
    });

    it('--apply deletes only target user monthly records across all 4 counters and logs audit', async () => {
      (SearchHistory.deleteMany as jest.Mock).mockResolvedValue({ deletedCount: 7 });
      (Scan.deleteMany as jest.Mock).mockResolvedValue({ deletedCount: 3 });
      (Report.deleteMany as jest.Mock).mockResolvedValue({ deletedCount: 2 });
      (ApiUsageDaily.deleteMany as jest.Mock).mockResolvedValue({ deletedCount: 2 });

      const result = await runDevResetQuota({ email: 'alice@example.test', apply: true });

      expect(result.applied).toBe(true);
      expect(result.dryRun).toBe(false);
      expect(result.auditLogged).toBe(true);
      expect(result.cleanedReportFiles).toBe(2);
      expect(result.resetCounts).toEqual({
        searches: 7,
        scans: 3,
        reports: 2,
        apiUsageRows: 2,
        apiRequestsTotal: 20,
      });

      expect(SearchHistory.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({ userId })
      );
      expect(Scan.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({ owner: userId })
      );
      expect(Report.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({ owner: userId })
      );
      expect(ApiUsageDaily.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({ owner: userId })
      );
      expect(dashboardService.clearCache).toHaveBeenCalledWith(userId.toString());
      expect(writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'dev.quota.reset',
          resource: 'user_quota',
          resourceId: userId.toString(),
        })
      );
    });
  });
});
