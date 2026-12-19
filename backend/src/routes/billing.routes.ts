import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import {
  billingController,
  cancelSubscriptionSchema,
  changePlanSchema,
  checkoutSessionSchema,
  completeTestCheckoutSchema,
} from '../controllers/billing.controller';

const router = Router();

// Public Stripe webhook endpoint (authenticated via HMAC Stripe-Signature)
router.post('/webhooks/stripe', (req, res, next) =>
  billingController.handleStripeWebhook(req, res, next)
);

router.use(authenticate);
router.use(apiRateLimiter);

router.get('/summary', (req, res, next) => billingController.getSummary(req, res, next));
router.get('/entitlements', (req, res, next) => billingController.getEntitlements(req, res, next));
router.post('/checkout', validateRequest(checkoutSessionSchema), (req, res, next) =>
  billingController.createCheckoutSession(req, res, next)
);
router.post('/test-mode/complete-checkout', validateRequest(completeTestCheckoutSchema), (req, res, next) =>
  billingController.completeTestModeCheckout(req, res, next)
);
router.post('/change-plan', validateRequest(changePlanSchema), (req, res, next) =>
  billingController.changePlan(req, res, next)
);
router.post('/cancel', validateRequest(cancelSubscriptionSchema), (req, res, next) =>
  billingController.cancelSubscription(req, res, next)
);
router.post('/reactivate', (req, res, next) => billingController.reactivateSubscription(req, res, next));
router.get('/invoices', (req, res, next) => billingController.listInvoices(req, res, next));
router.get('/invoices/:id/receipt', (req, res, next) =>
  billingController.downloadReceipt(req, res, next)
);

export default router;
