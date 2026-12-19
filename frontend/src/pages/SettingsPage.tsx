import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Monitor,
  Palette,
  Plug,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  BillingSummaryDto,
  NotificationPreferencesDto,
  OrgMemberRole,
  PrivacyPreferencesDto,
  SettingsOverviewDto,
  SignupPersona,
  TeamOverviewDto,
} from '@breachradar/shared';
import { useAuth } from '../context/AuthContext';
import { settingsService } from '../services/settingsService';
import { teamService } from '../services/teamService';
import { billingService } from '../services/billingService';
import { integrationService } from '../services/integrationService';
import { LoadingSpinner } from '../components/LoadingSpinner';

type SettingsTab = 'account' | 'team' | 'billing' | 'notifications' | 'privacy' | 'appearance';

const VALID_TABS: SettingsTab[] = [
  'account',
  'team',
  'billing',
  'notifications',
  'privacy',
  'appearance',
];

const panelClass = 'rounded-2xl border border-[var(--line)] bg-[var(--panel)] shadow-sm';
const fieldClass =
  'w-full rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:outline-none';

const PasswordField: React.FC<{
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, placeholder, value, onChange }) => {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-[var(--text)]">{label}</span>
      <span className="relative block">
        <input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`${fieldClass} pr-9`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
        >
          {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </span>
    </label>
  );
};

const Toggle: React.FC<{
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
      checked ? 'bg-[var(--primary)]' : 'bg-slate-400/50 dark:bg-slate-700'
    }`}
  >
    <span
      className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { refreshAuth, logout } = useAuth();

  const paramTab = searchParams.get('tab') as SettingsTab | null;
  const activeTab: SettingsTab = paramTab && VALID_TABS.includes(paramTab) ? paramTab : 'account';
  const inviteTokenFromUrl = searchParams.get('inviteToken') || '';

  const setActiveTab = (tab: SettingsTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const [overview, setOverview] = useState<SettingsOverviewDto | null>(null);
  const [teamOverview, setTeamOverview] = useState<TeamOverviewDto | null>(null);
  const [billingSummary, setBillingSummary] = useState<BillingSummaryDto | null>(null);
  const [activeIntegrationsCount, setActiveIntegrationsCount] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Profile modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [profileForm, setProfileForm] = useState<{
    name: string;
    signupPersona: SignupPersona;
  }>({ name: '', signupPersona: 'security_professional' });
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [savingPassword, setSavingPassword] = useState(false);

  // Sessions state
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  // Notifications & Privacy state
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferencesDto | null>(null);
  const [savingNotifs, setSavingNotifs] = useState(false);

  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPreferencesDto | null>(null);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Export & Delete modal
  const [exporting, setExporting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Team state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member' | 'analyst'>('member');
  const [invitingMember, setInvitingMember] = useState(false);
  const [acceptToken, setAcceptToken] = useState(inviteTokenFromUrl);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [teamActionId, setTeamActionId] = useState<string | null>(null);

  // Billing action state
  const [billingBusy, setBillingBusy] = useState(false);

  // Theme state synced with DashboardLayout
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    const stored =
      localStorage.getItem('breachradar.theme') || localStorage.getItem('breachradar.admin.theme');
    return stored === 'light' ? 'light' : 'dark';
  });

  const extractError = (err: any, fallback: string) =>
    err?.response?.data?.message || err?.message || fallback;

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  };

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const [settingsData, teamData, billingData, integrationsData] = await Promise.all([
        settingsService.getOverview(),
        teamService.getOverview(),
        billingService.getSummary(),
        integrationService.listIntegrations().catch(() => ({ integrations: [], total: 0 })),
      ]);

      setOverview(settingsData);
      setTeamOverview(teamData);
      setBillingSummary(billingData);
      setActiveIntegrationsCount(
        integrationsData.integrations.filter((i: { status: string }) => i.status === 'active').length
      );

      setProfileForm({
        name: settingsData.user.name,
        signupPersona: settingsData.user.signupPersona || 'security_professional',
      });
      setNotificationsEnabled(settingsData.notificationsEnabled);
      setNotifPrefs(settingsData.notificationPreferences);
      setPrivacyPrefs(settingsData.privacyPreferences);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (inviteTokenFromUrl) {
      setAcceptToken(inviteTokenFromUrl);
    }
  }, [inviteTokenFromUrl]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.name.trim()) return;
    setSavingProfile(true);
    try {
      await settingsService.updateProfile({
        name: profileForm.name.trim(),
        signupPersona: profileForm.signupPersona,
      });
      await Promise.all([refreshAuth(), loadAll(true)]);
      setIsEditProfileOpen(false);
      showToast(true, 'Profile updated successfully.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwords.current || !passwords.next) {
      showToast(false, 'Please complete all password fields.');
      return;
    }
    if (passwords.next.length < 8) {
      showToast(false, 'New password must be at least 8 characters long.');
      return;
    }
    if (passwords.next !== passwords.confirm) {
      showToast(false, 'New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await settingsService.changePassword({
        currentPassword: passwords.current,
        newPassword: passwords.next,
      });
      setPasswords({ current: '', next: '', confirm: '' });
      await loadAll(true);
      showToast(
        true,
        `Password updated. ${res?.revokedOtherSessions ?? 0} other session(s) signed out.`
      );
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to update password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingSessionId(sessionId);
    try {
      await settingsService.revokeSession(sessionId);
      await loadAll(true);
      showToast(true, 'Session revoked.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to revoke session.'));
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingOthers(true);
    try {
      const res = await settingsService.revokeOtherSessions();
      await loadAll(true);
      showToast(true, `Signed out ${res.revokedCount} other session(s).`);
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to revoke other sessions.'));
    } finally {
      setRevokingOthers(false);
    }
  };

  const handleSaveNotifications = async () => {
    if (!notifPrefs) return;
    setSavingNotifs(true);
    try {
      await settingsService.updateNotificationPreferences({
        notificationsEnabled,
        ...notifPrefs,
      });
      await loadAll(true);
      showToast(true, 'Notification preferences saved.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to save notification preferences.'));
    } finally {
      setSavingNotifs(false);
    }
  };

  const handleSavePrivacy = async () => {
    if (!privacyPrefs) return;
    setSavingPrivacy(true);
    try {
      await settingsService.updatePrivacyPreferences(privacyPrefs);
      await loadAll(true);
      showToast(true, 'Privacy and data retention policies updated.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to update privacy preferences.'));
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    try {
      const blob = await settingsService.exportData();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `breachradar-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(true, 'Personal data archive downloaded.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to export data bundle.'));
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText !== 'DELETE' || !deletePassword) return;
    setDeletingAccount(true);
    try {
      await settingsService.deleteAccount({
        currentPassword: deletePassword,
        confirmationText: deleteConfirmText,
      });
      setIsDeleteModalOpen(false);
      await logout();
      navigate('/login', { replace: true });
    } catch (err: any) {
      showToast(false, extractError(err, 'Account deletion failed.'));
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInvitingMember(true);
    try {
      await teamService.inviteMember({
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteEmail('');
      await loadAll(true);
      showToast(true, 'Team invitation dispatched.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to send invitation.'));
    } finally {
      setInvitingMember(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptToken.trim()) return;
    setAcceptingInvite(true);
    try {
      await teamService.acceptInvitation(acceptToken.trim());
      setAcceptToken('');
      const next = new URLSearchParams(searchParams);
      next.delete('inviteToken');
      setSearchParams(next, { replace: true });
      await Promise.all([refreshAuth(), loadAll(true)]);
      showToast(true, 'Invitation accepted. Organization context updated.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to accept invitation.'));
    } finally {
      setAcceptingInvite(false);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    setTeamActionId(invitationId);
    try {
      await teamService.revokeInvitation(invitationId);
      await loadAll(true);
      showToast(true, 'Invitation revoked.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to revoke invitation.'));
    } finally {
      setTeamActionId(null);
    }
  };

  const handleRoleChange = async (memberId: string, role: 'admin' | 'member' | 'analyst') => {
    setTeamActionId(memberId);
    try {
      await teamService.updateMemberRole(memberId, role);
      await loadAll(true);
      showToast(true, 'Member role updated.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to update member role.'));
    } finally {
      setTeamActionId(null);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setTeamActionId(memberId);
    try {
      await teamService.removeMember(memberId);
      await loadAll(true);
      showToast(true, 'Team member removed.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to remove team member.'));
    } finally {
      setTeamActionId(null);
    }
  };

  const handleCancelSubscription = async (immediate: boolean) => {
    setBillingBusy(true);
    try {
      await billingService.cancelSubscription(immediate);
      await Promise.all([refreshAuth(), loadAll(true)]);
      showToast(
        true,
        immediate
          ? 'Subscription canceled immediately and reverted to Free.'
          : 'Subscription scheduled to cancel at period end.'
      );
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to cancel subscription.'));
    } finally {
      setBillingBusy(false);
    }
  };

  const handleReactivateSubscription = async () => {
    setBillingBusy(true);
    try {
      await billingService.reactivateSubscription();
      await Promise.all([refreshAuth(), loadAll(true)]);
      showToast(true, 'Subscription auto-renewal reactivated.');
    } catch (err: any) {
      showToast(false, extractError(err, 'Failed to reactivate subscription.'));
    } finally {
      setBillingBusy(false);
    }
  };

  const handleDownloadReceipt = async (invoiceId: string, invoiceNumber: string) => {
    try {
      const blob = await billingService.downloadReceipt(invoiceId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoiceNumber}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      showToast(false, 'Unable to download receipt.');
    }
  };

  const applyTheme = (next: 'dark' | 'light') => {
    setThemeMode(next);
    window.dispatchEvent(new CustomEvent('breachradar-theme-change', { detail: next }));
    showToast(true, `Switched interface to ${next} mode.`);
  };

  if (loading) return <LoadingSpinner />;

  if (error || !overview || !billingSummary) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border border-rose-500/30 bg-[var(--panel)] p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-base font-bold text-[var(--text)]">Unable to Load Settings</h2>
        <p className="text-xs text-[var(--muted)]">{error || 'Unexpected response'}</p>
        <button
          type="button"
          onClick={() => loadAll(false)}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const { user, sessions } = overview;
  const ent = billingSummary.entitlements;
  const initials = (user.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const securityChecks = [
    { label: user.emailVerified ? 'Email Identity Verified' : 'Email Pending Verification', ok: user.emailVerified },
    { label: 'Password Hash Protection Active', ok: true },
    { label: `Session Count Healthy (${sessions.length} active)`, ok: sessions.length <= 5 },
    { label: notificationsEnabled ? 'Security Alerts Enabled' : 'Security Alerts Paused', ok: notificationsEnabled },
  ];
  const securityScore = securityChecks.filter((c) => c.ok).length * 25;

  const canManageTeamOrBilling =
    teamOverview?.currentUserRole === 'owner' || teamOverview?.currentUserRole === 'admin';

  const settingsTabs: { id: SettingsTab; label: string; icon: React.ElementType }[] = [
    { id: 'account', label: 'Account & Security', icon: ShieldCheck },
    { id: 'team', label: 'Team & Roles', icon: Users },
    { id: 'billing', label: 'Billing & Plan', icon: CreditCard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Privacy & Data', icon: Lock },
    { id: 'appearance', label: 'Appearance', icon: Palette },
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Header + Tab Bar */}
      <div className={`${panelClass} p-6`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
              <Settings className="h-3.5 w-3.5" />
              <span>Workspace &amp; Account Administration</span>
            </div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-[var(--text)]">
              Settings, Team &amp; Billing
            </h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Manage credentials, active sessions, organization members, subscription plan entitlements, and data privacy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/upgrade"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Manage Plan ({ent.planName})</span>
            </Link>
          </div>
        </div>

        <div className="mt-5 flex overflow-x-auto border-t border-[var(--line)] pt-3 gap-1.5">
          {settingsTabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap ${
                  active
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            toast.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Security Health</span>
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">{securityScore} / 100</div>
          <div className="text-[10px] text-emerald-500 font-bold">
            {securityScore >= 75 ? 'Healthy' : 'Needs Review'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Active Sessions</span>
            <Monitor className="h-4 w-4 text-blue-500" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">{sessions.length}</div>
          <div className="text-[10px] text-[var(--muted)]">
            {sessions.some((s) => s.isCurrent) ? '1 current device' : 'Active refresh tokens'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Team Seats</span>
            <Users className="h-4 w-4 text-purple-500" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">
            {teamOverview ? `${teamOverview.activeSeatCount} / ${teamOverview.seatLimit}` : '1 / 1'}
          </div>
          <div className="text-[10px] text-[var(--muted)]">
            {teamOverview?.pendingInviteCount ?? 0} pending invite(s)
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Integrations</span>
            <Plug className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">
            {activeIntegrationsCount} Active
          </div>
          <div className="text-[10px] text-[var(--muted)]">Limit: {ent.limits.integrations}</div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Current Plan</span>
            <CreditCard className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">{ent.planName}</div>
          <div className="text-[10px] text-emerald-500 font-bold capitalize">
            {ent.subscriptionStatus} • {ent.billingCycle}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
            <span>Log Retention</span>
            <Database className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1 text-xl font-black text-[var(--text)]">
            {privacyPrefs?.activityRetentionDays ?? 365} Days
          </div>
          <div className="text-[10px] text-[var(--muted)]">GDPR Export Ready</div>
        </div>
      </div>

      {/* TAB 1: ACCOUNT & SECURITY */}
      {activeTab === 'account' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Profile Card */}
            <section className={`${panelClass} p-5 lg:col-span-2`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text)]">Profile &amp; Credentials</h2>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    Identity details, organization tier, and account verification status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(true)}
                  className="shrink-0 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-bold text-[var(--text)] hover:border-[var(--primary)] transition"
                >
                  Edit Profile
                </button>
              </div>

              <div className="mt-4 flex items-center gap-3.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/10 text-base font-black text-[var(--primary)]">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-base font-black text-[var(--text)]">{user.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-mono text-[var(--muted)]">{user.email}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        user.emailVerified
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                      }`}
                    >
                      {user.emailVerified ? <Check className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                      {user.emailVerified ? 'Email Verified' : 'Not Verified'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--line)] pt-4 sm:grid-cols-4">
                <div className="rounded-lg bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                  <div className="text-[10px] font-semibold text-[var(--muted)]">Member Since</div>
                  <div className="mt-1 text-xs font-bold text-[var(--text)]">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                  <div className="text-[10px] font-semibold text-[var(--muted)]">Plan Tier</div>
                  <div className="mt-1 text-xs font-bold text-[var(--text)]">{ent.planName}</div>
                </div>
                <div className="rounded-lg bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                  <div className="text-[10px] font-semibold text-[var(--muted)]">Org Role</div>
                  <div className="mt-1 text-xs font-bold capitalize text-[var(--text)]">
                    {teamOverview?.currentUserRole || 'owner'}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--panel-soft)] p-2.5 border border-[var(--line)]">
                  <div className="text-[10px] font-semibold text-[var(--muted)]">Persona</div>
                  <div className="mt-1 truncate text-xs font-bold text-[var(--text)] capitalize">
                    {(user.signupPersona || 'security_professional').replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
            </section>

            {/* Security Hygiene Summary */}
            <section className={`${panelClass} flex flex-col justify-between p-5`}>
              <div>
                <h2 className="text-sm font-bold text-[var(--text)]">Account Hygiene</h2>
                <p className="mt-0.5 text-xs text-[var(--muted)]">Live posture verification</p>
                <ul className="mt-4 space-y-2">
                  {securityChecks.map((check) => (
                    <li key={check.label} className="flex items-center gap-2 text-xs text-[var(--text)]">
                      {check.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                      )}
                      <span>{check.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={handleExportData}
                disabled={exporting}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2 text-xs font-bold text-[var(--text)] hover:border-[var(--primary)] transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exporting ? 'Preparing Archive...' : 'Download Data Export'}</span>
              </button>
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Change Password */}
            <section className={`${panelClass} p-5`}>
              <div className="flex items-center gap-2 mb-1">
                <KeyRound className="h-4 w-4 text-[var(--primary)]" />
                <h2 className="text-sm font-bold text-[var(--text)]">Change Password</h2>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Changing your password immediately signs out all other active device sessions.
              </p>

              <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
                <PasswordField
                  label="Current Password"
                  placeholder="Enter current password"
                  value={passwords.current}
                  onChange={(current) => setPasswords((p) => ({ ...p, current }))}
                />
                <PasswordField
                  label="New Password (min. 8 chars)"
                  placeholder="Enter new password"
                  value={passwords.next}
                  onChange={(next) => setPasswords((p) => ({ ...p, next }))}
                />
                <PasswordField
                  label="Confirm New Password"
                  placeholder="Repeat new password"
                  value={passwords.confirm}
                  onChange={(confirm) => setPasswords((p) => ({ ...p, confirm }))}
                />

                <button
                  type="submit"
                  disabled={savingPassword}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60 transition"
                >
                  {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Update Password</span>
                </button>
              </form>
            </section>

            {/* Active Sessions */}
            <section className={`${panelClass} flex flex-col justify-between p-5`}>
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--text)]">Active Sessions</h2>
                    <p className="text-xs text-[var(--muted)]">
                      Refresh tokens stored securely in MongoDB for your account.
                    </p>
                  </div>
                  <span className="rounded bg-[var(--panel-soft)] border border-[var(--line)] px-2 py-0.5 text-[10px] font-mono text-[var(--muted)]">
                    {sessions.length} active
                  </span>
                </div>

                <ul className="mt-4 space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {sessions.length === 0 ? (
                    <li className="rounded-lg border border-dashed border-[var(--line)] p-4 text-center text-xs text-[var(--muted)]">
                      No active refresh sessions recorded.
                    </li>
                  ) : (
                    sessions.map((session) => (
                      <li
                        key={session.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                            <Laptop className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-bold text-[var(--text)]">
                                {session.os} • {session.browser}
                              </span>
                              {session.isCurrent && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-500">
                                  Current
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[10px] text-[var(--muted)] font-mono">
                              IP: {session.ipAddress} • Created {new Date(session.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                        </div>
                        {!session.isCurrent && (
                          <button
                            type="button"
                            disabled={revokingSessionId === session.id}
                            onClick={() => handleRevokeSession(session.id)}
                            className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-500 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        )}
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <button
                type="button"
                disabled={revokingOthers || sessions.length <= 1}
                onClick={handleRevokeOtherSessions}
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/20 disabled:opacity-50 transition"
              >
                {revokingOthers && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Sign Out From All Other Devices</span>
              </button>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: TEAM & ROLES */}
      {activeTab === 'team' && teamOverview && (
        <div className="space-y-5">
          {/* Organization Seat Overview & Invite Form */}
          <div className="grid gap-5 lg:grid-cols-3">
            <section className={`${panelClass} p-5 lg:col-span-2 space-y-4`}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text)]">
                    {teamOverview.organization.name}
                  </h2>
                  <p className="text-xs text-[var(--muted)]">
                    Role: <span className="font-semibold capitalize">{teamOverview.currentUserRole}</span> •{' '}
                    Seats used:{' '}
                    <span className="font-mono font-bold text-[var(--text)]">
                      {teamOverview.activeSeatCount + teamOverview.pendingInviteCount} /{' '}
                      {teamOverview.seatLimit}
                    </span>{' '}
                    ({teamOverview.activeSeatCount} active, {teamOverview.pendingInviteCount} pending)
                  </p>
                </div>
                {teamOverview.activeSeatCount + teamOverview.pendingInviteCount >=
                  teamOverview.seatLimit && (
                  <Link
                    to="/upgrade"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Add Seats
                  </Link>
                )}
              </div>

              {canManageTeamOrBilling ? (
                <form
                  onSubmit={handleInviteMember}
                  className="grid gap-3 sm:grid-cols-12 pt-3 border-t border-[var(--line)]"
                >
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                      Invite Colleague by Email
                    </label>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="analyst@company.com"
                      className={fieldClass}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-[var(--muted)] mb-1">
                      Role
                    </label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'admin' | 'member' | 'analyst')}
                      className={fieldClass}
                    >
                      <option value="member">Member</option>
                      <option value="analyst">Analyst</option>
                      {teamOverview.currentUserRole === 'owner' && (
                        <option value="admin">Admin</option>
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-3 flex items-end">
                    <button
                      type="submit"
                      disabled={invitingMember}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
                    >
                      {invitingMember ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )}
                      <span>Send Invite</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-xs text-[var(--muted)]">
                  Contact an organization owner or admin to invite or remove team members.
                </div>
              )}
            </section>

            {/* Accept Invitation Card */}
            <section className={`${panelClass} p-5 space-y-3`}>
              <div>
                <h2 className="text-sm font-bold text-[var(--text)]">Accept Invitation</h2>
                <p className="text-xs text-[var(--muted)]">
                  Have a team invitation token? Paste it below to join that organization.
                </p>
              </div>
              <form onSubmit={handleAcceptInvite} className="space-y-2.5">
                <input
                  type="text"
                  value={acceptToken}
                  onChange={(e) => setAcceptToken(e.target.value)}
                  placeholder="Paste invitation token"
                  className={fieldClass}
                />
                <button
                  type="submit"
                  disabled={acceptingInvite || !acceptToken.trim()}
                  className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] py-2 text-xs font-bold text-[var(--text)] hover:border-[var(--primary)] disabled:opacity-50"
                >
                  {acceptingInvite ? 'Joining...' : 'Join Organization'}
                </button>
              </form>
            </section>
          </div>

          {/* Active Members Table */}
          <section className={`${panelClass} p-5 space-y-3`}>
            <h3 className="text-sm font-bold text-[var(--text)]">
              Organization Members ({teamOverview.members.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--muted)] text-[11px]">
                    <th className="py-2 pr-4 font-semibold">Member</th>
                    <th className="py-2 pr-4 font-semibold">Email</th>
                    <th className="py-2 pr-4 font-semibold">Role</th>
                    <th className="py-2 pr-4 font-semibold">Joined</th>
                    <th className="py-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {teamOverview.members.map((member) => {
                    const editable =
                      canManageTeamOrBilling &&
                      member.role !== 'owner' &&
                      !member.isCurrentUser &&
                      (teamOverview.currentUserRole === 'owner' || member.role !== 'admin');
                    return (
                      <tr key={member.id} className="hover:bg-[var(--panel-soft)]/50">
                        <td className="py-2.5 pr-4 font-bold text-[var(--text)]">
                          {member.name}
                          {member.isCurrentUser && (
                            <span className="ml-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                              You
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[var(--muted)]">{member.email}</td>
                        <td className="py-2.5 pr-4">
                          {editable ? (
                            <select
                              aria-label={`Role for ${member.email}`}
                              value={member.role}
                              disabled={teamActionId === member.id}
                              onChange={(e) =>
                                handleRoleChange(
                                  member.id,
                                  e.target.value as 'admin' | 'member' | 'analyst'
                                )
                              }
                              className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-1 text-xs text-[var(--text)]"
                            >
                              <option value="member">member</option>
                              <option value="analyst">analyst</option>
                              {teamOverview.currentUserRole === 'owner' && (
                                <option value="admin">admin</option>
                              )}
                            </select>
                          ) : (
                            <span className="rounded-full border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[var(--text)]">
                              {member.role}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">
                          {new Date(member.joinedAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 text-right">
                          {editable ? (
                            <button
                              type="button"
                              disabled={teamActionId === member.id}
                              onClick={() => handleRemoveMember(member.id)}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-500 hover:bg-rose-500/20"
                            >
                              Remove
                            </button>
                          ) : (
                            <span className="text-[11px] text-[var(--muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Invitations Table */}
          <section className={`${panelClass} p-5 space-y-3`}>
            <h3 className="text-sm font-bold text-[var(--text)]">
              Team Invitations ({teamOverview.invitations.length})
            </h3>
            {teamOverview.invitations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--line)] p-5 text-center text-xs text-[var(--muted)]">
                No invitations have been sent for this organization yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)] text-[11px]">
                      <th className="py-2 pr-4 font-semibold">Email</th>
                      <th className="py-2 pr-4 font-semibold">Role</th>
                      <th className="py-2 pr-4 font-semibold">Status</th>
                      <th className="py-2 pr-4 font-semibold">Expires</th>
                      <th className="py-2 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {teamOverview.invitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[var(--panel-soft)]/50">
                        <td className="py-2.5 pr-4 font-mono text-[var(--text)]">{inv.email}</td>
                        <td className="py-2.5 pr-4 capitalize text-[var(--text)]">{inv.role}</td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              inv.status === 'pending'
                                ? 'bg-amber-500/10 text-amber-500'
                                : inv.status === 'accepted'
                                ? 'bg-emerald-500/10 text-emerald-500'
                                : 'bg-slate-500/10 text-[var(--muted)]'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">
                          {new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 text-right">
                          {inv.status === 'pending' && canManageTeamOrBilling ? (
                            <button
                              type="button"
                              disabled={teamActionId === inv.id}
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-500 hover:bg-rose-500/20"
                            >
                              Revoke
                            </button>
                          ) : (
                            <span className="text-[11px] text-[var(--muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: BILLING & PLAN */}
      {activeTab === 'billing' && (
        <div className="space-y-5">
          <section className={`${panelClass} p-5 space-y-4`}>
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-[var(--text)]">
                    Subscription: {ent.planName}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                      ent.subscriptionStatus === 'active'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                    }`}
                  >
                    {ent.subscriptionStatus}
                  </span>
                  <span className="rounded-full border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--muted)] uppercase">
                    Stripe ({billingSummary.gateway.mode})
                  </span>
                </div>
                <p className="text-xs text-[var(--muted)] mt-1">
                  Billing cycle: <span className="capitalize font-semibold">{ent.billingCycle}</span>
                  {ent.currentPeriodEnd && (
                    <> • Current period ends {new Date(ent.currentPeriodEnd).toLocaleDateString()}</>
                  )}
                  {ent.cancelAtPeriodEnd && <> • Scheduled for cancellation at period end</>}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/upgrade"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Change / Upgrade Plan</span>
                </Link>
                {canManageTeamOrBilling &&
                  ent.planSlug !== 'free' &&
                  (ent.cancelAtPeriodEnd ? (
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={handleReactivateSubscription}
                      className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-500"
                    >
                      Reactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={() => handleCancelSubscription(false)}
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-500"
                    >
                      Cancel Renewal
                    </button>
                  ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-[var(--line)]">
              {[
                { label: 'Monthly Searches', used: ent.usage.searchesThisMonth, limit: ent.limits.searches },
                { label: 'Monitored Domains', used: ent.usage.domainsCount, limit: ent.limits.domains },
                { label: 'Watchlist Capacity', used: ent.usage.watchlistCount, limit: ent.limits.watchlistSize },
                { label: 'Monthly Reports', used: ent.usage.reportsThisMonth, limit: ent.limits.reports },
                { label: 'Active API Keys', used: ent.usage.apiKeysActive, limit: ent.limits.apiKeys },
                { label: 'Public API Calls (Today)', used: ent.usage.apiRequestsToday, limit: ent.limits.apiDailyLimit },
                { label: 'Configured Integrations', used: ent.usage.integrationsCount, limit: ent.limits.integrations },
                { label: 'Team Seats', used: ent.usage.teamSeatsUsed, limit: ent.limits.teamSeats },
                { label: 'Monthly Scans', used: ent.usage.scansThisMonth, limit: ent.limits.scans },
              ].map((meter) => {
                const pct =
                  meter.limit > 0 ? Math.min(100, Math.round((meter.used / meter.limit) * 100)) : 0;
                return (
                  <div
                    key={meter.label}
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3"
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[var(--muted)]">{meter.label}</span>
                      <span className="font-mono font-bold text-[var(--text)]">
                        {meter.used.toLocaleString()} / {meter.limit.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--panel)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--primary)] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={`${panelClass} p-5 space-y-3`}>
            <h3 className="text-sm font-bold text-[var(--text)]">Invoice History</h3>
            {billingSummary.invoices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--line)] p-6 text-center text-xs text-[var(--muted)]">
                No invoices recorded yet. Visit the Upgrade page to subscribe or run a test-mode upgrade.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)] text-[11px]">
                      <th className="py-2 pr-4 font-semibold">Invoice #</th>
                      <th className="py-2 pr-4 font-semibold">Plan</th>
                      <th className="py-2 pr-4 font-semibold">Amount</th>
                      <th className="py-2 pr-4 font-semibold">Status</th>
                      <th className="py-2 pr-4 font-semibold">Date</th>
                      <th className="py-2 font-semibold text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {billingSummary.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[var(--panel-soft)]/50">
                        <td className="py-2.5 pr-4 font-mono font-bold text-[var(--text)]">
                          {inv.invoiceNumber}
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--text)]">
                          {inv.planName} ({inv.billingCycle})
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-[var(--text)]">
                          ${(inv.amountCents / 100).toFixed(2)} {inv.currency}
                        </td>
                        <td className="py-2.5 pr-4 uppercase font-bold text-[10px]">
                          <span
                            className={`rounded-full px-2 py-0.5 ${
                              inv.status === 'paid'
                                ? 'bg-emerald-500/10 text-emerald-500'
                                : 'bg-amber-500/10 text-amber-500'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-[var(--muted)]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleDownloadReceipt(inv.id, inv.invoiceNumber)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--primary)]"
                          >
                            <Download className="h-3 w-3" />
                            <span>Receipt</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS */}
      {activeTab === 'notifications' && notifPrefs && (
        <section className={`${panelClass} p-5 space-y-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--line)] pb-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">Notification Preferences</h2>
              <p className="text-xs text-[var(--muted)]">
                Control how BreachRadar sends security alerts, scan summaries, and billing notices.
              </p>
            </div>
            <Link
              to="/integrations"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-1.5 text-xs font-bold text-[var(--text)] hover:border-[var(--primary)]"
            >
              <Plug className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>Manage Webhook &amp; Slack Channels</span>
            </Link>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
            <div>
              <div className="text-xs font-bold text-[var(--text)]">Master Email Notifications</div>
              <div className="text-[11px] text-[var(--muted)]">
                Enable or pause all non-authentication alert dispatches to {user.email}.
              </div>
            </div>
            <Toggle
              label="Master Email Notifications"
              checked={notificationsEnabled}
              onChange={setNotificationsEnabled}
            />
          </div>

          <div className="space-y-3">
            {(
              [
                {
                  key: 'breachAlerts',
                  title: 'Data Breach Detection Alerts',
                  desc: 'Immediate notice when monitored domains or watchlist targets match newly ingested breaches.',
                },
                {
                  key: 'scanCompleted',
                  title: 'Scheduled Scan Summaries',
                  desc: 'Dispatch consolidated summaries after watchlist and domain surveillance scans finish.',
                },
                {
                  key: 'securityAdvisories',
                  title: 'Critical Security Advisories',
                  desc: 'Important security bulletins and credential safety notices.',
                },
                {
                  key: 'weeklyDigest',
                  title: 'Weekly Threat Digest',
                  desc: 'Weekly rollup of catalog additions and asset exposure status.',
                },
                {
                  key: 'billingAlerts',
                  title: 'Billing & Quota Thresholds',
                  desc: 'Renewal reminders, invoice confirmations, and quota warnings.',
                },
                {
                  key: 'productUpdates',
                  title: 'Product Changelogs',
                  desc: 'Release notes for new BreachRadar modules and public API capabilities.',
                },
              ] as const
            ).map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)]/50 p-3.5"
              >
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">{item.title}</div>
                  <div className="text-[11px] text-[var(--muted)]">{item.desc}</div>
                </div>
                <Toggle
                  label={item.title}
                  checked={notifPrefs[item.key]}
                  disabled={!notificationsEnabled}
                  onChange={(val) =>
                    setNotifPrefs((prev) => (prev ? { ...prev, [item.key]: val } : prev))
                  }
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-[var(--line)]">
            <button
              type="button"
              disabled={savingNotifs}
              onClick={handleSaveNotifications}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
            >
              {savingNotifs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save Notification Preferences</span>
            </button>
          </div>
        </section>
      )}

      {/* TAB 5: PRIVACY & DATA */}
      {activeTab === 'privacy' && privacyPrefs && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={`${panelClass} p-5 space-y-4`}>
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">Telemetry &amp; Retention Policies</h2>
              <p className="text-xs text-[var(--muted)]">
                Configure telemetry sharing and retention windows stored with your account.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">Share Usage Telemetry</div>
                  <div className="text-[11px] text-[var(--muted)]">Anonymized latency metrics.</div>
                </div>
                <Toggle
                  label="Share Usage Telemetry"
                  checked={privacyPrefs.shareUsageTelemetry}
                  onChange={(v) =>
                    setPrivacyPrefs((p) => (p ? { ...p, shareUsageTelemetry: v } : p))
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">Personalized Advisories</div>
                  <div className="text-[11px] text-[var(--muted)]">Tailor catalog guidance to your assets.</div>
                </div>
                <Toggle
                  label="Personalized Advisories"
                  checked={privacyPrefs.personalizedAdvisories}
                  onChange={(v) =>
                    setPrivacyPrefs((p) => (p ? { ...p, personalizedAdvisories: v } : p))
                  }
                />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[var(--line)]">
              {(
                [
                  { key: 'emailHistoryRetentionDays', label: 'Email Search History Retention' },
                  { key: 'domainHistoryRetentionDays', label: 'Domain Search Cache Retention' },
                  { key: 'reportRetentionDays', label: 'Generated Report Retention' },
                  { key: 'activityRetentionDays', label: 'Audit & Activity Retention' },
                ] as const
              ).map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-[var(--text)]">{item.label}</span>
                  <select
                    aria-label={item.label}
                    value={privacyPrefs[item.key]}
                    onChange={(e) =>
                      setPrivacyPrefs((p) =>
                        p ? { ...p, [item.key]: Number(e.target.value) } : p
                      )
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1 text-xs text-[var(--text)]"
                  >
                    <option value={30}>30 Days</option>
                    <option value={90}>90 Days</option>
                    <option value={180}>180 Days</option>
                    <option value={365}>365 Days</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                disabled={savingPrivacy}
                onClick={handleSavePrivacy}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60"
              >
                {savingPrivacy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Privacy Policy</span>
              </button>
            </div>
          </section>

          <section className={`${panelClass} p-5 flex flex-col justify-between space-y-4`}>
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--text)]">Data Portability &amp; Erasure</h2>
                <p className="text-xs text-[var(--muted)]">
                  Export a redacted JSON archive of all your records or permanently delete your account.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4 space-y-3">
                <div className="text-xs font-bold text-[var(--text)]">Export Personal Data Archive</div>
                <p className="text-[11px] text-[var(--muted)]">
                  Includes profile, preferences, watchlist targets (masked), alerts, scan history, managed domains, reports metadata, and invoices. Passwords and secrets are excluded.
                </p>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportData}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white hover:brightness-110"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{exporting ? 'Exporting...' : 'Download JSON Archive'}</span>
                </button>
              </div>

              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-500">
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Account Permanently</span>
                </div>
                <p className="text-[11px] text-[var(--muted)]">
                  Permanently deletes your user identity, watchlist, domains, reports, API keys, integrations, and active sessions. This cannot be undone.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDeletePassword('');
                    setDeleteConfirmText('');
                    setIsDeleteModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete My Account</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: APPEARANCE */}
      {activeTab === 'appearance' && (
        <section className={`${panelClass} p-5 space-y-4`}>
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">Interface Theme</h2>
            <p className="text-xs text-[var(--muted)]">
              Switch between Dark Operations Console and High-Contrast Light Mode immediately.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            <button
              type="button"
              onClick={() => applyTheme('dark')}
              className={`rounded-xl border p-4 text-left transition ${
                themeMode === 'dark'
                  ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                  : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--primary)]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--text)]">Dark Console</span>
                {themeMode === 'dark' && <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Optimized obsidian palette for extended security operations.
              </p>
            </button>
            <button
              type="button"
              onClick={() => applyTheme('light')}
              className={`rounded-xl border p-4 text-left transition ${
                themeMode === 'light'
                  ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                  : 'border-[var(--line)] bg-[var(--panel-soft)] hover:border-[var(--primary)]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--text)]">Light Workspace</span>
                {themeMode === 'light' && <CheckCircle2 className="h-4 w-4 text-[var(--primary)]" />}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Crisp light surfaces designed for bright office environments.
              </p>
            </button>
          </div>
        </section>
      )}

      {/* MODAL: EDIT PROFILE */}
      {isEditProfileOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <h3 className="text-base font-bold text-[var(--text)]">Edit Profile</h3>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Account Email</label>
                <input type="email" disabled value={user.email} className={`${fieldClass} opacity-60`} />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">Security Persona</label>
                <select
                  value={profileForm.signupPersona}
                  onChange={(e) =>
                    setProfileForm((p) => ({
                      ...p,
                      signupPersona: e.target.value as SignupPersona,
                    }))
                  }
                  className={fieldClass}
                >
                  <option value="security_professional">Security Professional</option>
                  <option value="business_owner">Business Owner</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(false)}
                  className="rounded-xl border border-[var(--line)] px-4 py-2 text-xs font-semibold text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="rounded-xl bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE ACCOUNT */}
      {isDeleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[var(--panel)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2 text-rose-500">
                <Shield className="h-5 w-5" />
                <h3 className="text-base font-bold text-[var(--text)]">Confirm Account Deletion</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleDeleteAccount} className="space-y-3 text-xs">
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-500 font-medium">
                Permanent action: all watchlist items, alerts, domains, reports, API keys, integrations, and active sessions will be permanently erased.
              </div>
              <PasswordField
                label="Current Password"
                placeholder="Enter password to verify identity"
                value={deletePassword}
                onChange={setDeletePassword}
              />
              <div>
                <label className="block font-semibold text-[var(--text)] mb-1">
                  Type <code className="font-mono text-rose-500">DELETE</code> to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className={fieldClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="rounded-xl border border-[var(--line)] px-4 py-2 text-xs font-semibold text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deletingAccount || deleteConfirmText !== 'DELETE' || !deletePassword}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {deletingAccount ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
