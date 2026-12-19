import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './layout/AdminLayout';
import { RequireRole } from './layout/RequireRole';
import { AdminRouteFallback } from './layout/AdminRouteFallback';
import { AdminNotFoundPage } from './pages/AdminNotFoundPage';

const OverviewPage = lazy(async () => {
  const mod = await import('./pages/overview/OverviewPage');
  return { default: mod.OverviewPage };
});

const UsersPage = lazy(async () => {
  const mod = await import('./pages/users/UsersPage');
  return { default: mod.UsersPage };
});

const SubscriptionsPage = lazy(async () => {
  const mod = await import('./pages/subscriptions/SubscriptionsPage');
  return { default: mod.SubscriptionsPage };
});

const OrganizationsPage = lazy(async () => {
  const mod = await import('./pages/organizations/OrganizationsPage');
  return { default: mod.OrganizationsPage };
});

const RolesPage = lazy(async () => {
  const mod = await import('./pages/roles/RolesPage');
  return { default: mod.RolesPage };
});

const ApiAccessPage = lazy(async () => {
  const mod = await import('./pages/api-access/ApiAccessPage');
  return { default: mod.ApiAccessPage };
});

const AuditLogsPage = lazy(async () => {
  const mod = await import('./pages/audit-logs/AuditLogsPage');
  return { default: mod.AuditLogsPage };
});

const AnnouncementsPage = lazy(async () => {
  const mod = await import('./pages/announcements/AnnouncementsPage');
  return { default: mod.AnnouncementsPage };
});

const OsintDashboardPage = lazy(async () => {
  const mod = await import('./pages/osint/OsintDashboardPage');
  return { default: mod.OsintDashboardPage };
});

const LewUsersPage = lazy(async () => {
  const mod = await import('./pages/osint/LewUsersPage');
  return { default: mod.LewUsersPage };
});

const OsintIntelligencePage = lazy(async () => {
  const mod = await import('./pages/osint/OsintIntelligencePage');
  return { default: mod.OsintIntelligencePage };
});

const MonitoringDashboardPage = lazy(async () => {
  const mod = await import('./pages/monitoring/MonitoringDashboardPage');
  return { default: mod.MonitoringDashboardPage };
});

const ThreatsAlertsPage = lazy(async () => {
  const mod = await import('./pages/monitoring/ThreatsAlertsPage');
  return { default: mod.ThreatsAlertsPage };
});

const ScansPage = lazy(async () => {
  const mod = await import('./pages/monitoring/ScansPage');
  return { default: mod.ScansPage };
});

const DarkWebMonitoringPage = lazy(async () => {
  const mod = await import('./pages/monitoring/DarkWebMonitoringPage');
  return { default: mod.DarkWebMonitoringPage };
});

const ReportsPage = lazy(async () => {
  const mod = await import('./pages/monitoring/ReportsPage');
  return { default: mod.ReportsPage };
});

const IntegrationsPage = lazy(async () => {
  const mod = await import('./pages/integrations/IntegrationsPage');
  return { default: mod.IntegrationsPage };
});

const SettingsPage = lazy(async () => {
  const mod = await import('./pages/settings/SettingsPage');
  return { default: mod.SettingsPage };
});

const BillingPlansPage = lazy(async () => {
  const mod = await import('./pages/billing/BillingPlansPage');
  return { default: mod.BillingPlansPage };
});

const SystemHealthPage = lazy(async () => {
  const mod = await import('./pages/system-health/SystemHealthPage');
  return { default: mod.SystemHealthPage };
});

const SupportTicketsPage = lazy(async () => {
  const mod = await import('./pages/support/SupportTicketsPage');
  return { default: mod.SupportTicketsPage };
});

function withSuspense(element: React.ReactNode) {
  return <Suspense fallback={<AdminRouteFallback />}>{element}</Suspense>;
}

export const AdminRoutes: React.FC = () => {
  return (
    <Routes>
      <Route
        element={
          <RequireRole role="admin">
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route index element={withSuspense(<OverviewPage />)} />
        <Route path="dashboard" element={<Navigate to="/admin" replace />} />
        <Route path="users" element={withSuspense(<UsersPage />)} />
        <Route path="subscriptions" element={withSuspense(<SubscriptionsPage />)} />
        <Route path="organizations" element={withSuspense(<OrganizationsPage />)} />
        <Route path="roles" element={withSuspense(<RolesPage />)} />
        <Route path="api-access" element={withSuspense(<ApiAccessPage />)} />
        <Route path="settings" element={withSuspense(<SettingsPage />)} />
        <Route path="audit-logs" element={withSuspense(<AuditLogsPage />)} />
        <Route path="announcements" element={withSuspense(<AnnouncementsPage />)} />
        <Route path="osint" element={withSuspense(<OsintDashboardPage />)} />
        <Route path="osint/dashboard" element={<Navigate to="/admin/osint" replace />} />
        <Route path="osint/verification-requests" element={withSuspense(<OsintDashboardPage />)} />
        <Route path="osint/users" element={withSuspense(<LewUsersPage />)} />
        <Route path="osint/intelligence" element={withSuspense(<OsintIntelligencePage />)} />
        <Route path="osint/categories" element={<Navigate to="/admin/osint/intelligence" replace />} />
        <Route path="monitoring" element={withSuspense(<MonitoringDashboardPage />)} />
        <Route path="monitoring/dashboard" element={<Navigate to="/admin/monitoring" replace />} />
        <Route path="monitoring/threats" element={withSuspense(<ThreatsAlertsPage />)} />
        <Route path="threats" element={<Navigate to="/admin/monitoring/threats" replace />} />
        <Route path="monitoring/scans" element={withSuspense(<ScansPage />)} />
        <Route path="scans" element={<Navigate to="/admin/monitoring/scans" replace />} />
        <Route path="monitoring/dark-web" element={withSuspense(<DarkWebMonitoringPage />)} />
        <Route path="dark-web" element={<Navigate to="/admin/monitoring/dark-web" replace />} />
        <Route path="monitoring/reports" element={withSuspense(<ReportsPage />)} />
        <Route path="reports" element={<Navigate to="/admin/monitoring/reports" replace />} />
        <Route path="integrations" element={withSuspense(<IntegrationsPage />)} />
        <Route path="billing" element={withSuspense(<BillingPlansPage />)} />
        <Route path="plans" element={<Navigate to="/admin/billing" replace />} />
        <Route path="system-health" element={withSuspense(<SystemHealthPage />)} />
        <Route path="support" element={withSuspense(<SupportTicketsPage />)} />
        <Route path="help" element={<Navigate to="/admin/support" replace />} />
        <Route path="*" element={<AdminNotFoundPage />} />
      </Route>
    </Routes>
  );
};
