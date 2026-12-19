import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { DashboardLayout } from '../layouts/DashboardLayout';

import { LandingPage } from '../pages/LandingPage';
import { PricingPage } from '../pages/PricingPage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { VerifyEmailPage } from '../pages/VerifyEmailPage';
import { PlaceholderPublicPage } from '../pages/PlaceholderPublicPage';

import { DashboardPage } from '../pages/DashboardPage';
import { EmailSearchPage } from '../pages/EmailSearchPage';
import { DomainSearchPage } from '../pages/DomainSearchPage';
import { BreachesPage } from '../pages/BreachesPage';
import { DarkWebPage } from '../pages/DarkWebPage';
import { OsintPage } from '../pages/OsintPage';
import { MonitoringPage } from '../pages/MonitoringPage';
import { WatchlistPage } from '../pages/WatchlistPage';
import { AlertsPage } from '../pages/AlertsPage';
import { ReportsPage } from '../pages/ReportsPage';
import { ApiAccessPage } from '../pages/ApiAccessPage';
import { IntegrationsPage } from '../pages/IntegrationsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { UpgradePage } from '../pages/UpgradePage';
import { PasswordCheckerPage } from '../pages/PasswordCheckerPage';
import { AboutPage } from '../pages/AboutPage';
import { AdminRoutes } from '../admin/AdminRoutes';


export const AppRoutes: React.FC = () => {
  return (
    <Routes>
      {/* Public Routes */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/about" element={<AboutPage />} />

        {/* Public Placeholders */}
        <Route
          path="/features"
          element={
            <PlaceholderPublicPage
              category="Platform Capabilities"
              title="Full-Spectrum Exposure Intelligence Features"
              subtitle="Explore continuous dark web surveillance, breach tracking, OSINT monitoring, and REST API access."
            />
          }
        />
        <Route
          path="/resources"
          element={
            <PlaceholderPublicPage
              category="Knowledge & Documentation"
              title="Threat Intelligence Resources & Guides"
              subtitle="Documentation, breach analysis whitepapers, and exposure prevention best practices."
            />
          }
        />
        <Route
          path="/trust-center"
          element={
            <PlaceholderPublicPage
              category="Compliance & Governance"
              title="BreachRadar Trust Center & Security Policies"
              subtitle="SOC2 Type II compliance reports, data encryption standards, and GDPR compliance."
            />
          }
        />
        <Route
          path="/status"
          element={
            <PlaceholderPublicPage
              category="System Operations"
              title="Real-Time System & API Status"
              subtitle="All systems operational. Breach index ingestion and worker queues are 100% active."
            />
          }
        />
        <Route
          path="/contact"
          element={
            <PlaceholderPublicPage
              category="Enterprise Contact"
              title="Contact BreachRadar Security Team"
              subtitle="Connect with our security architects for enterprise deployment or custom SLAs."
            />
          }
        />
        <Route
          path="/privacy"
          element={
            <PlaceholderPublicPage
              category="Privacy Policy"
              title="Privacy Policy & Data Rights"
              subtitle="Our commitment to confidential data handling and privacy-preserving authorization."
            />
          }
        />
        <Route
          path="/terms"
          element={
            <PlaceholderPublicPage
              category="Terms of Service"
              title="Terms of Service & Usage Policies"
              subtitle="Standard SaaS service agreements, API rate limits, and acceptable use guidelines."
            />
          }
        />
      </Route>

      {/* Authenticated Dashboard Routes */}
      <Route element={<DashboardLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/search/email" element={<EmailSearchPage />} />
        <Route path="/search/domain" element={<DomainSearchPage />} />
        <Route path="/breaches" element={<BreachesPage />} />
        <Route path="/password-checker" element={<PasswordCheckerPage />} />
        <Route path="/dark-web" element={<DarkWebPage />} />
        <Route path="/osint" element={<OsintPage />} />
        <Route path="/monitoring" element={<MonitoringPage />} />
        <Route path="/watchlist" element={<WatchlistPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/api-access" element={<ApiAccessPage />} />
        <Route path="/integrations" element={<IntegrationsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/*" element={<SettingsPage />} />
        <Route path="/upgrade" element={<UpgradePage />} />
      </Route>

      <Route path="/admin/*" element={<AdminRoutes />} />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
