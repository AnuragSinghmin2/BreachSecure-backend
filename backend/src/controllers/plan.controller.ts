import { Request, Response, NextFunction } from 'express';
import { planService } from '../services/plan.service';

export class PlanController {
  async getPlans(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const plans = await planService.getAllActivePlans();
      res.status(200).json({
        success: true,
        data: plans,
      });
    } catch (error) {
      next(error);
    }
  }

  async getPlanBySlug(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { slug } = req.params;
      const plan = await planService.getPlanBySlug(slug);
      if (!plan) {
        res.status(404).json({ success: false, message: 'Subscription plan not found' });
        return;
      }
      res.status(200).json({
        success: true,
        data: plan,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const planController = new PlanController();
