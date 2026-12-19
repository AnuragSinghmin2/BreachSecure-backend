import { SubscriptionPlan, ISubscriptionPlanDocument } from '../models/SubscriptionPlan';

export class PlanService {
  async getAllActivePlans(): Promise<ISubscriptionPlanDocument[]> {
    return SubscriptionPlan.find({ isActive: true }).sort({ sortOrder: 1 }).exec();
  }

  async getPlanBySlug(slug: string): Promise<ISubscriptionPlanDocument | null> {
    return SubscriptionPlan.findOne({ slug, isActive: true }).exec();
  }

  async getPlanById(id: string): Promise<ISubscriptionPlanDocument | null> {
    return SubscriptionPlan.findById(id).exec();
  }
}

export const planService = new PlanService();
