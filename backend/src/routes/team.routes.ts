import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { apiRateLimiter } from '../middleware/rateLimiter.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import {
  acceptInviteSchema,
  inviteMemberSchema,
  teamController,
  updateMemberRoleSchema,
} from '../controllers/team.controller';

const router = Router();

router.use(authenticate);
router.use(apiRateLimiter);

router.get('/', (req, res, next) => teamController.getOverview(req, res, next));
router.post('/invitations', validateRequest(inviteMemberSchema), (req, res, next) =>
  teamController.inviteMember(req, res, next)
);
router.post('/invitations/accept', validateRequest(acceptInviteSchema), (req, res, next) =>
  teamController.acceptInvitation(req, res, next)
);
router.delete('/invitations/:id', (req, res, next) => teamController.revokeInvitation(req, res, next));
router.patch('/members/:id', validateRequest(updateMemberRoleSchema), (req, res, next) =>
  teamController.updateMemberRole(req, res, next)
);
router.delete('/members/:id', (req, res, next) => teamController.removeMember(req, res, next));

export default router;
