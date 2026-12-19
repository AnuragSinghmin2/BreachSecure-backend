import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { billingService } from '../services/billing.service';
import { entitlementsService } from '../services/entitlements.service';

export const checkoutSessionSchema = z.object({
  planSlug: z.enum(['free', 'starter', 'professional', 'enterprise']),
  billingCycle: z.enum(['monthly', 'yearly']).default('monthly'),
});

export const completeTestCheckoutSchema = z.object({
  sessionId: z.string().trim().min(5, 'Session ID is required'),
});

export const changePlanSchema = z.object({
  planSlug: z.enum(['free', 'starter', 'professional', 'enterprise']),
  billingCycle: z.enum(['monthly', 'yearly']).default('monthly'),
});

export const cancelSubscriptionSchema = z.object({
  immediate: z.boolean().default(false),
});

export class BillingController {
  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.getBillingSummary(req.user!.userId);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getEntitlements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await entitlementsService.getSummaryForUser(req.user!.userId);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createCheckoutSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.createCheckoutSession(
        req.user!.userId,
        req.body.planSlug,
        req.body.billingCycle,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async completeTestModeCheckout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.completeTestModeCheckout(
        req.user!.userId,
        req.body.sessionId,
        req.ip
      );
      res.status(200).json({
        success: true,
        message: 'Test-mode payment completed and subscription updated.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async changePlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.changePlan(
        req.user!.userId,
        req.body.planSlug,
        req.body.billingCycle,
        req.ip
      );
      res.status(200).json({
        success: true,
        message: 'Subscription plan updated.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async cancelSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.cancelSubscription(
        req.user!.userId,
        Boolean(req.body?.immediate),
        req.ip
      );
      res.status(200).json({
        success: true,
        message: req.body?.immediate
          ? 'Subscription canceled immediately and reverted to Free.'
          : 'Subscription scheduled for cancellation at period end.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async reactivateSubscription(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await billingService.reactivateSubscription(req.user!.userId, req.ip);
      res.status(200).json({
        success: true,
        message: 'Subscription auto-renewal reactivated.',
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  async listInvoices(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const invoices = await billingService.listInvoices(req.user!.userId);
      res.status(200).json({ success: true, data: { invoices } });
    } catch (error) {
      next(error);
    }
  }

  async downloadReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { filename, content } = await billingService.getInvoiceReceipt(
        req.user!.userId,
        req.params.id
      );
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(content);
    } catch (error) {
      next(error);
    }
  }

  async handleStripeWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawBody: Buffer | string = (req as any).rawBody || JSON.stringify(req.body || {});
      const signatureHeader = req.get('stripe-signature');
      const result = await billingService.handleStripeWebhook(rawBody, signatureHeader, req.ip);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }
}

export const billingController = new BillingController();
