import slugify from 'slugify';
import { Organization, IOrganizationDocument } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Subscription } from '../models/Subscription';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { DEFAULT_PLAN_SLUG } from '@breachradar/shared';

export class OrganizationService {
  async createOrganization(name: string, ownerId: string): Promise<IOrganizationDocument> {
    let slug = slugify(name, { lower: true, strict: true });
    
    // Ensure unique slug
    const existing = await Organization.findOne({ slug });
    if (existing) {
      slug = `${slug}-${Date.now().toString(36)}`;
    }

    const org = await Organization.create({
      name,
      slug,
      ownerId,
      status: 'active',
    });

    // Create Org Member for owner
    await OrganizationMember.create({
      organizationId: org._id,
      userId: ownerId,
      role: 'owner',
      status: 'active',
    });

    // Assign Free Plan by default
    let freePlan = await SubscriptionPlan.findOne({ slug: DEFAULT_PLAN_SLUG });
    if (!freePlan) {
      freePlan = await SubscriptionPlan.create({
        name: 'Free',
        slug: DEFAULT_PLAN_SLUG,
        monthlyPrice: 0,
        yearlyPrice: 0,
        currency: 'USD',
        domainLimit: 1,
        seatLimit: 1,
        scanLimit: 10,
        searchLimit: 25,
        monitoringLimit: 1,
        apiLimit: 0,
        reportLimit: 2,
        features: ['Basic Email Exposure Search'],
        isActive: true,
        sortOrder: 1,
      });
    }

    await Subscription.create({
      organizationId: org._id,
      planId: freePlan._id,
      status: 'active',
      billingCycle: 'monthly',
      provider: 'free_tier',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000), // 10 years for free tier
    });

    return org;
  }

  async getOrganizationForUser(userId: string): Promise<IOrganizationDocument | null> {
    const member = await OrganizationMember.findOne({ userId, status: 'active' }).exec();
    if (!member) return null;
    return Organization.findById(member.organizationId).exec();
  }

  async getSubscriptionForOrg(orgId: string) {
    return Subscription.findOne({ organizationId: orgId }).populate('planId').exec();
  }
}

export const organizationService = new OrganizationService();
