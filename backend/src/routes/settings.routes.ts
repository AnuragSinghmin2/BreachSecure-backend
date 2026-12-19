import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import {
  changePasswordSchema,
  deleteAccountSchema,
  settingsController,
  updateNotificationPrefsSchema,
  updatePrivacyPrefsSchema,
  updateProfileSchema,
} from '../controllers/settings.controller';

const router = Router();

router.use(authenticate);
router.use(apiRateLimiter);

router.get('/', (req, res, next) => settingsController.getOverview(req, res, next));
router.patch('/profile', validateRequest(updateProfileSchema), (req, res, next) =>
  settingsController.updateProfile(req, res, next)
);
router.post('/password', validateRequest(changePasswordSchema), (req, res, next) =>
  settingsController.changePassword(req, res, next)
);
router.patch('/notifications', validateRequest(updateNotificationPrefsSchema), (req, res, next) =>
  settingsController.updateNotificationPreferences(req, res, next)
);
router.patch('/privacy', validateRequest(updatePrivacyPrefsSchema), (req, res, next) =>
  settingsController.updatePrivacyPreferences(req, res, next)
);
router.post('/sessions/revoke-others', (req, res, next) =>
  settingsController.revokeOtherSessions(req, res, next)
);
router.delete('/sessions/:id', (req, res, next) => settingsController.revokeSession(req, res, next));
router.get('/export', (req, res, next) => settingsController.exportData(req, res, next));
router.post('/account/delete', validateRequest(deleteAccountSchema), (req, res, next) =>
  settingsController.deleteAccount(req, res, next)
);

export default router;
