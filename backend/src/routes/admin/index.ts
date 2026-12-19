import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { adminErrorHandler, adminResponseShape } from '../../utils/adminErrors';
import { getSidebarCounts } from '../../controllers/admin/counts.controller';
import { getOverview } from '../../controllers/admin/overview.controller';
import { listUsers, getUsersSummary, patchUser } from '../../controllers/admin/users.controller';
import { listTeams, createTeam, patchTeam, deleteTeam } from '../../controllers/admin/teams.controller';
import { listOrganizations, getOrganizationsSummary } from '../../controllers/admin/organizations.controller';
import { listRoles, getRolesSummary } from '../../controllers/admin/roles.controller';
import {
  listApiKeys,
  getApiKeysSummary,
  createApiKey,
  updateApiKey,
  rotateApiKey,
  revokeApiKey,
} from '../../controllers/admin/apiAccess.controller';
import { apiKeyRateLimiter } from '../../middleware/rateLimiter.middleware';
import {
  listAuditLogs,
  getAuditLogsSummary,
  getAuditLogDetail,
} from '../../controllers/admin/auditLogs.controller';
import {
  listAnnouncements,
  getAnnouncementsSummary,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
} from '../../controllers/admin/announcements.controller';
import {
  getOsintDashboardSummary,
  listVerificationRequests,
  approveVerificationRequest,
  rejectVerificationRequest,
  listLewUsers,
  getLewUsersSummary,
  createLewUser,
  updateLewUser,
  deleteLewUser,
  listOsintCategories,
  getOsintCategoriesSummary,
  createOsintCategory,
  updateOsintCategory,
  deleteOsintCategory,
} from '../../controllers/admin/osint.controller';
import {
  listInvitations,
  createInvitation,
  resendInvitation,
  revokeInvitation,
} from '../../controllers/admin/invitations.controller';
import {
  listSubscriptions,
  getSubscriptionsSummary,
  getSubscriptionDetails,
  changeSubscriptionPlan,
  cancelSubscription,
  reactivateSubscription,
} from '../../controllers/admin/subscriptions.controller';
import {
  getMonitoringSummary,
  listMonitoringAlerts,
  updateMonitoringAlert,
  getThreatsSummary,
  getScansSummary,
  getDarkWebSummary,
  getReportsSummary,
} from '../../controllers/admin/monitoring.controller';
import { getIntegrationsSummary } from '../../controllers/admin/integrations.controller';
import { getSettingsSummary, updateSettings } from '../../controllers/admin/settings.controller';
import {
  getBillingSummary,
  createOrUpdatePlan,
  testPaymentGateways,
} from '../../controllers/admin/billing.controller';
import { getSystemHealthSummary } from '../../controllers/admin/systemHealth.controller';
import {
  getSupportSummary,
  listTickets,
  createTicket,
  updateTicket,
  deleteTicket,
} from '../../controllers/admin/support.controller';
import { revealAdminPii } from '../../controllers/admin/pii.controller';

const router = Router();
const adminOrSuperAdmin = requireRole('admin', 'super_admin');
const superAdminOnly = requireRole('super_admin');

router.use(adminResponseShape);
router.use(requireAuth);
router.use(adminOrSuperAdmin);

// Sidebar badge counts
router.get('/_counts', adminOrSuperAdmin, getSidebarCounts);

// Overview
router.get('/overview', adminOrSuperAdmin, getOverview);

// Users
router.get('/users', adminOrSuperAdmin, listUsers);
router.get('/users/summary', adminOrSuperAdmin, getUsersSummary);
router.patch('/users/:id', superAdminOnly, patchUser);

// Teams
router.get('/teams', adminOrSuperAdmin, listTeams);
router.post('/teams', adminOrSuperAdmin, createTeam);
router.patch('/teams/:id', adminOrSuperAdmin, patchTeam);
router.delete('/teams/:id', superAdminOnly, deleteTeam);

// Invitations
router.get('/invitations', adminOrSuperAdmin, listInvitations);
router.post('/invitations', adminOrSuperAdmin, createInvitation);
router.post('/invitations/:id/resend', adminOrSuperAdmin, resendInvitation);
router.post('/invitations/:id/revoke', adminOrSuperAdmin, revokeInvitation);

// Organizations
router.get('/organizations', adminOrSuperAdmin, listOrganizations);
router.get('/organizations/summary', adminOrSuperAdmin, getOrganizationsSummary);

// Roles & Permissions
router.get('/roles', adminOrSuperAdmin, listRoles);
router.get('/roles/summary', adminOrSuperAdmin, getRolesSummary);

// API Access & Keys
router.get('/api-keys', adminOrSuperAdmin, listApiKeys);
router.get('/api-keys/summary', adminOrSuperAdmin, getApiKeysSummary);
router.post('/api-keys', superAdminOnly, apiKeyRateLimiter, createApiKey);
router.patch('/api-keys/:id', superAdminOnly, apiKeyRateLimiter, updateApiKey);
router.post('/api-keys/:id/rotate', superAdminOnly, apiKeyRateLimiter, rotateApiKey);
router.post('/api-keys/:id/revoke', superAdminOnly, apiKeyRateLimiter, revokeApiKey);

// Audit Logs
router.get('/audit-logs', adminOrSuperAdmin, listAuditLogs);
router.get('/audit-logs/summary', adminOrSuperAdmin, getAuditLogsSummary);
router.get('/audit-logs/:id', adminOrSuperAdmin, getAuditLogDetail);

// Subscriptions
router.get('/subscriptions', adminOrSuperAdmin, listSubscriptions);
router.get('/subscriptions/summary', adminOrSuperAdmin, getSubscriptionsSummary);
router.get('/subscriptions/:id', adminOrSuperAdmin, getSubscriptionDetails);
router.patch('/subscriptions/:id/plan', superAdminOnly, changeSubscriptionPlan);
router.post('/subscriptions/:id/cancel', superAdminOnly, cancelSubscription);
router.post('/subscriptions/:id/reactivate', superAdminOnly, reactivateSubscription);

// Announcements
router.get('/announcements', adminOrSuperAdmin, listAnnouncements);
router.get('/announcements/summary', adminOrSuperAdmin, getAnnouncementsSummary);
router.post('/announcements', adminOrSuperAdmin, createAnnouncement);
router.patch('/announcements/:id', adminOrSuperAdmin, updateAnnouncement);
router.delete('/announcements/:id', superAdminOnly, deleteAnnouncement);

// OSINT Dashboard & Verification Requests
router.get('/osint/summary', adminOrSuperAdmin, getOsintDashboardSummary);
router.get('/osint/verification-requests', adminOrSuperAdmin, listVerificationRequests);
router.post('/osint/verification-requests/:id/approve', adminOrSuperAdmin, approveVerificationRequest);
router.post('/osint/verification-requests/:id/reject', adminOrSuperAdmin, rejectVerificationRequest);

// OSINT LEW User Management
router.get('/osint/users', adminOrSuperAdmin, listLewUsers);
router.get('/osint/users/summary', adminOrSuperAdmin, getLewUsersSummary);
router.post('/osint/users', adminOrSuperAdmin, createLewUser);
router.patch('/osint/users/:id', adminOrSuperAdmin, updateLewUser);
router.delete('/osint/users/:id', superAdminOnly, deleteLewUser);

// OSINT Categories & Intelligence
router.get('/osint/categories', adminOrSuperAdmin, listOsintCategories);
router.get('/osint/categories/summary', adminOrSuperAdmin, getOsintCategoriesSummary);
router.post('/osint/categories', adminOrSuperAdmin, createOsintCategory);
router.patch('/osint/categories/:id', adminOrSuperAdmin, updateOsintCategory);
router.delete('/osint/categories/:id', superAdminOnly, deleteOsintCategory);

// Monitoring Dashboard & Alerts
router.get('/monitoring/summary', adminOrSuperAdmin, getMonitoringSummary);
router.get('/monitoring/threats/summary', adminOrSuperAdmin, getThreatsSummary);
router.get('/monitoring/scans/summary', adminOrSuperAdmin, getScansSummary);
router.get('/monitoring/dark-web/summary', adminOrSuperAdmin, getDarkWebSummary);
router.get('/monitoring/reports/summary', adminOrSuperAdmin, getReportsSummary);
router.get('/monitoring/alerts', adminOrSuperAdmin, listMonitoringAlerts);
router.patch('/monitoring/alerts/:id', adminOrSuperAdmin, updateMonitoringAlert);

// Integrations
router.get('/integrations/summary', adminOrSuperAdmin, getIntegrationsSummary);

// Settings
router.get('/settings/summary', adminOrSuperAdmin, getSettingsSummary);
router.patch('/settings', superAdminOnly, updateSettings);

// Billing & Plans
router.get('/billing/summary', adminOrSuperAdmin, getBillingSummary);
router.post('/billing/plans', superAdminOnly, createOrUpdatePlan);
router.post('/billing/gateways/test', superAdminOnly, testPaymentGateways);

// System Health
router.get('/system-health/summary', adminOrSuperAdmin, getSystemHealthSummary);

// Support Tickets
router.get('/support/summary', adminOrSuperAdmin, getSupportSummary);
router.get('/support/tickets', adminOrSuperAdmin, listTickets);
router.post('/support/tickets', adminOrSuperAdmin, createTicket);
router.patch('/support/tickets/:id', adminOrSuperAdmin, updateTicket);
router.delete('/support/tickets/:id', superAdminOnly, deleteTicket);

// Super-Admin Audited PII Reveal
router.post('/pii/reveal', superAdminOnly, revealAdminPii);

router.use(adminErrorHandler);

export default router;
