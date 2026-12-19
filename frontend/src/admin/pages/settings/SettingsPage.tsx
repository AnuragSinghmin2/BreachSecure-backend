import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Sliders,
  Shield,
  Bell,
  User,
  Code2,
  Database,
  Globe,
  Mail,
  Clock,
  Calendar,
  Languages,
  LayoutDashboard,
  ListFilter,
  Moon,
  Sun,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Network,
  ShieldAlert,
  ScrollText,
  MessageSquare,
  Smartphone,
  MailCheck,
  FileBarChart,
  HardDrive,
  Key,
  Webhook,
  SlidersHorizontal,
  CheckCircle2,
  ChevronRight,
  X,
  Save,
  Check,
  RefreshCw,
  Search,
  Download,
  RotateCcw,
  ExternalLink,
  Info,
  Server,
  Fingerprint,
  Radio,
  FileCheck2,
  Activity,
  Layers,
} from 'lucide-react';
import { adminClient } from '../../api/adminClient';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface ISettingsKPIs {
  systemConfig: { value: number | string; label: string; change: string; positive: boolean | null };
  securityPolicies: { value: number | string; label: string; change: string; positive: boolean | null };
  notificationChannels: { value: number | string; label: string; change: string; positive: boolean | null };
  userPreferences: { value: number | string; label: string; change: string; positive: boolean | null };
  apiRateLimits: { value: number | string; label: string; change: string; positive: boolean | null };
  dataRetention: { value: number | string; label: string; change: string; positive: boolean | null };
}

export interface ISettingsData {
  general: {
    platformName: string;
    contactEmail: string;
    timeZone: string;
    dateFormat: string;
    systemLanguage: string;
    defaultLandingPage: string;
    itemsPerPage: number;
    enableDarkMode: boolean;
  };
  security: {
    twoFactorAuth: boolean;
    sessionTimeout: string;
    passwordPolicy: boolean;
    ipAllowlist: boolean;
    loginAttemptLimit: string;
    enableAuditLogging: boolean;
  };
  notifications: {
    emailNotifications: boolean;
    smsNotifications: boolean;
    pushNotifications: boolean;
    dailyDigest: boolean;
    weeklyReports: boolean;
  };
  dataRetention: {
    logRetentionPeriod: string;
    alertRetentionPeriod: string;
    scanDataRetention: string;
    reportRetentionPeriod: string;
    autoCleanOldData: boolean;
  };
  apiAccess: {
    apiAccess: boolean;
    apiRateLimit: string;
    apiKeyExpiry: string;
    activeApiKeys: number;
    webhookSignatureVerification: boolean;
  };
  systemPreferences: {
    defaultSeverityThreshold: string;
    autoUpdateThreatFeeds: boolean;
    enableMaintenanceMode: boolean;
    maintenanceMessage: string;
  };
  backupRecovery: {
    automaticBackups: boolean;
    backupFrequency: string;
    lastBackupStatus: string;
    lastBackupTime: string;
    backupSize: string;
    restorePoint: string;
  };
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_KPIS: ISettingsKPIs = {
  systemConfig: { value: 7, label: 'Persisted Sections', change: 'MongoDB stored', positive: true },
  securityPolicies: { value: 0, label: 'Enabled Controls', change: 'Loading...', positive: true },
  notificationChannels: { value: 0, label: 'Active Channels', change: 'Loading...', positive: true },
  userPreferences: { value: 0, label: 'Platform Accounts', change: 'Database', positive: true },
  apiRateLimits: { value: 0, label: 'Active API Keys', change: 'Live count', positive: true },
  dataRetention: { value: '365 Days', label: 'Alert Retention', change: '', positive: null },
};

const EMPTY_SETTINGS: ISettingsData = {
  general: {
    platformName: 'BreachRadar',
    contactEmail: 'support@breachradar.com',
    timeZone: '(UTC+05:30) Asia/Kolkata',
    dateFormat: 'MMM DD, YYYY',
    systemLanguage: 'English',
    defaultLandingPage: 'Dashboard',
    itemsPerPage: 10,
    enableDarkMode: true,
  },
  security: {
    twoFactorAuth: true,
    sessionTimeout: '30 min',
    passwordPolicy: true,
    ipAllowlist: false,
    loginAttemptLimit: '5 Attempts',
    enableAuditLogging: true,
  },
  notifications: {
    emailNotifications: true,
    smsNotifications: false,
    pushNotifications: true,
    dailyDigest: true,
    weeklyReports: true,
  },
  dataRetention: {
    logRetentionPeriod: '180 Days',
    alertRetentionPeriod: '365 Days',
    scanDataRetention: '90 Days',
    reportRetentionPeriod: '730 Days',
    autoCleanOldData: true,
  },
  apiAccess: {
    apiAccess: true,
    apiRateLimit: 'Plan-based',
    apiKeyExpiry: '365 Days',
    activeApiKeys: 0,
    webhookSignatureVerification: true,
  },
  systemPreferences: {
    defaultSeverityThreshold: 'Medium',
    autoUpdateThreatFeeds: true,
    enableMaintenanceMode: false,
    maintenanceMessage: "We're under maintenance. Please try again later.",
  },
  backupRecovery: {
    automaticBackups: false,
    backupFrequency: 'Daily',
    lastBackupStatus: 'Not configured',
    lastBackupTime: 'Never',
    backupSize: '0 B',
    restorePoint: 'None',
  },
};

// ─── Reusable Toggle Component ────────────────────────────────────────────────

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({ checked, onChange, disabled }) => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const isDisabled = Boolean(disabled || !isSuperAdmin);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={isDisabled}
      title={!isSuperAdmin ? 'Super Admin required to modify settings' : undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (!isDisabled) onChange(!checked);
      }}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-all duration-200 ease-in-out focus:outline-none ${
        checked
          ? 'bg-purple-600 shadow-sm shadow-purple-500/40 ring-1 ring-purple-400/40'
          : 'bg-[var(--panel-soft)] border border-[var(--line)]'
      } ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:scale-105 active:scale-95'}`}
    >
      <span
        className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
};

// ─── Modal State Type ─────────────────────────────────────────────────────────

interface EditModalState {
  title: string;
  fieldKey: string;
  section: keyof ISettingsData;
  type: 'text' | 'select' | 'number' | 'info';
  options?: { label: string; value: string | number }[];
  currentValue: any;
  description?: string;
}

// ─── Main Component ───────────────────────────────────────────────────────────

export const SettingsPage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [kpis, setKpis] = useState<ISettingsKPIs>(EMPTY_KPIS);
  const [settings, setSettings] = useState<ISettingsData>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [editModal, setEditModal] = useState<EditModalState | null>(null);
  const [modalValue, setModalValue] = useState<any>('');
  const [confirmMaintenance, setConfirmMaintenance] = useState<boolean | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'general' | 'security' | 'notifications' | 'retention' | 'api' | 'system' | 'backup'>('all');

  // Fetch settings from backend
  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminClient.get('/settings/summary');
      if (res.data) {
        if (res.data.kpis) setKpis(res.data.kpis);
        if (res.data.settings) setSettings(res.data.settings);
      }
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // Toast timer
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Patch Settings in backend
  const patchSetting = useCallback(
    async (section: keyof ISettingsData, updates: Record<string, any>, successMsg?: string) => {
      // Optimistic update
      setSettings((prev) => ({
        ...prev,
        [section]: {
          ...prev[section],
          ...updates,
        },
      }));

      // Special handler for dark mode
      if (section === 'general' && 'enableDarkMode' in updates) {
        const nextMode = updates.enableDarkMode ? 'dark' : 'light';
        localStorage.setItem('breachradar.admin.theme', nextMode);
        const shell = document.querySelector('.admin-shell');
        if (shell) {
          shell.setAttribute('data-theme', nextMode);
        }
      }

      try {
        const res = await adminClient.patch('/settings', {
          [section]: updates,
        });
        if (res.data?.settings) {
          setSettings(res.data.settings);
        }
        if (successMsg) setToast(successMsg);
        await fetchSettings();
      } catch (err: any) {
        setToast(err?.response?.data?.error?.message || 'Failed to save setting');
        await fetchSettings();
      }
    },
    [fetchSettings]
  );

  const openEditor = (
    title: string,
    section: keyof ISettingsData,
    fieldKey: string,
    type: 'text' | 'select' | 'number' | 'info',
    options?: { label: string; value: string | number }[],
    description?: string
  ) => {
    const val = (settings[section] as any)[fieldKey];
    setEditModal({
      title,
      fieldKey,
      section,
      type,
      options,
      currentValue: val,
      description,
    });
    setModalValue(val);
  };

  const handleSaveModal = () => {
    if (!editModal) return;
    patchSetting(
      editModal.section,
      { [editModal.fieldKey]: modalValue },
      `${editModal.title} updated successfully`
    );
    setEditModal(null);
  };

  // Export JSON configuration file
  const handleExportConfig = () => {
    const exportData = {
      project: 'BreachRadar Enterprise',
      exportedAt: new Date().toISOString(),
      kpis,
      configuration: settings,
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `breachradar-settings-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast('Configuration snapshot exported successfully');
  };

  // Reset to system defaults
  const handleResetDefaults = () => {
    setSettings(EMPTY_SETTINGS);
    setKpis(EMPTY_KPIS);
    setToast('Settings reset to baseline defaults (save a setting to persist)');
  };

  // Filter check for sections based on search query and active tab
  const showSection = (sec: 'general' | 'security' | 'notifications' | 'retention' | 'api' | 'system' | 'backup') => {
    if (activeTab !== 'all') {
      if (activeTab !== sec) return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    if (sec === 'general' && ('general platform email timezone language dark'.includes(q) || settings.general.platformName.toLowerCase().includes(q))) return true;
    if (sec === 'security' && ('security 2fa two-factor password timeout audit login allowlist'.includes(q))) return true;
    if (sec === 'notifications' && ('notification email sms push digest report channel'.includes(q))) return true;
    if (sec === 'retention' && ('retention log alert scan report data clean storage'.includes(q))) return true;
    if (sec === 'api' && ('api rate limit key expiry webhook access token'.includes(q))) return true;
    if (sec === 'system' && ('system preference maintenance threshold feed'.includes(q))) return true;
    if (sec === 'backup' && ('backup recovery restore snapshot size'.includes(q))) return true;
    return false;
  };

  return (
    <div className="space-y-4 font-sans text-[var(--text)] pb-12">
      {/* ─── 0. TOP ACTION & METADATA BAR ────────────────────────────────────── */}
      <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)]">
              System Settings & Configuration
            </h1>
            <span className="hidden sm:inline-block text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 border border-purple-500/20 font-semibold">
              v2.4.0 Production
            </span>
          </div>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Configure system baselines, access control policies, notification dispatchers, and automated retention limits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Quick Search */}
          <div className="relative flex-1 md:w-56">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-soft)]" />
            <input
              type="text"
              placeholder="Search settings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-full pl-8 pr-7 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] hover:text-[var(--text)]"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Reset Defaults */}
          <button
            type="button"
            disabled
            title="Not available yet"
            className="h-8 px-2.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted-soft)] opacity-50 cursor-not-allowed text-xs font-medium flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Not available yet</span>
          </button>

          {/* Export JSON */}
          <button
            type="button"
            onClick={handleExportConfig}
            className="h-8 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Config</span>
          </button>
        </div>
      </div>

      {/* ─── QUICK NAVIGATION TABS ─────────────────────────────────────────── */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs border-b border-[var(--line)] scrollbar-none">
        {[
          { id: 'all', label: 'All Settings (24)' },
          { id: 'general', label: 'General' },
          { id: 'security', label: 'Security & Auth' },
          { id: 'notifications', label: 'Notifications' },
          { id: 'retention', label: 'Data & Retention' },
          { id: 'api', label: 'API & Access' },
          { id: 'system', label: 'Preferences' },
          { id: 'backup', label: 'Backup & Recovery' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all text-xs ${
                isActive
                  ? 'bg-purple-600 text-white font-bold shadow-sm'
                  : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ─── 1. TOP ROW: 6 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* KPI 1: System Configuration */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-purple-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">System Configuration</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.systemConfig.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.systemConfig.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
              <Sliders className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.systemConfig.change}</span>
          </div>
        </div>

        {/* KPI 2: Security Policies */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-emerald-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Security Policies</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.securityPolicies.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.securityPolicies.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Shield className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.securityPolicies.change}</span>
          </div>
        </div>

        {/* KPI 3: Notification Channels */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-amber-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Notification Channels</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.notificationChannels.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.notificationChannels.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Bell className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.notificationChannels.change}</span>
          </div>
        </div>

        {/* KPI 4: User Preferences */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-blue-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">User Preferences</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.userPreferences.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.userPreferences.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
              <User className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.userPreferences.change}</span>
          </div>
        </div>

        {/* KPI 5: API Rate Limits */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-violet-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">API Rate Limits</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.apiRateLimits.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.apiRateLimits.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400 shrink-0">
              <Code2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-emerald-500 font-semibold flex items-center gap-1 font-mono">
            <span>{kpis.apiRateLimits.change}</span>
          </div>
        </div>

        {/* KPI 6: Data Retention */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm transition-all hover:border-pink-500/40 hover:shadow-md flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-0.5">
              <span className="text-[11px] font-medium text-[var(--muted)]">Data Retention</span>
              <div className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] font-mono">
                {kpis.dataRetention.value}
              </div>
              <div className="text-[10px] text-[var(--muted)]">{kpis.dataRetention.label}</div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-[10px] text-[var(--muted-soft)] font-mono">
            <span>{kpis.dataRetention.change}</span>
          </div>
        </div>
      </div>

      {/* ─── 2. ROW 2: 3 WIDE CARDS ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* CARD 1: General Settings */}
        {showSection('general') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-purple-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400">
                    <Sliders className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">General Settings</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                  8 active
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* Platform Name */}
                <button
                  type="button"
                  onClick={() => openEditor('Platform Name', 'general', 'platformName', 'text', undefined, 'Public workspace and platform branding name.')}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <Globe className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Platform Name</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.platformName}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Contact Email */}
                <button
                  type="button"
                  onClick={() => openEditor('Contact Email', 'general', 'contactEmail', 'text', undefined, 'Main operational support and notification sender email.')}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <Mail className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Contact Email</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.contactEmail}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Time Zone */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Time Zone', 'general', 'timeZone', 'select', [
                      { label: '(UTC+05:30) Asia/Kolkata', value: '(UTC+05:30) Asia/Kolkata' },
                      { label: '(UTC+00:00) UTC / GMT', value: '(UTC+00:00) UTC / GMT' },
                      { label: '(UTC-05:00) America/New_York', value: '(UTC-05:00) America/New_York' },
                      { label: '(UTC-08:00) America/Los_Angeles', value: '(UTC-08:00) America/Los_Angeles' },
                      { label: '(UTC+01:00) Europe/London', value: '(UTC+01:00) Europe/London' },
                    ], 'Standard time calculation for scan schedules and logs.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <Clock className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Time Zone</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.timeZone}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Date Format */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Date Format', 'general', 'dateFormat', 'select', [
                      { label: 'May 15, 2025 (MM DD, YYYY)', value: 'May 15, 2025 (MM DD, YYYY)' },
                      { label: '15/05/2025 (DD/MM/YYYY)', value: '15/05/2025 (DD/MM/YYYY)' },
                      { label: '2025-05-15 (YYYY-MM-DD)', value: '2025-05-15 (YYYY-MM-DD)' },
                    ], 'Date representation across logs, audit feeds, and tables.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <Calendar className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Date Format</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.dateFormat}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* System Language */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('System Language', 'general', 'systemLanguage', 'select', [
                      { label: 'English', value: 'English' },
                      { label: 'Hindi', value: 'Hindi' },
                      { label: 'Spanish', value: 'Spanish' },
                      { label: 'German', value: 'German' },
                      { label: 'French', value: 'French' },
                    ], 'Admin UI localization language.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <Languages className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">System Language</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.systemLanguage}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Default Landing Page */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Default Landing Page', 'general', 'defaultLandingPage', 'select', [
                      { label: 'Dashboard', value: 'Dashboard' },
                      { label: 'Threats & Alerts', value: 'Threats & Alerts' },
                      { label: 'OSINT Intelligence', value: 'OSINT Intelligence' },
                      { label: 'LEW User Management', value: 'LEW User Management' },
                    ], 'Default route opened upon authentication.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <LayoutDashboard className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Default Landing Page</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.defaultLandingPage}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Items Per Page */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Items Per Page', 'general', 'itemsPerPage', 'select', [
                      { label: '10 rows', value: 10 },
                      { label: '25 rows', value: 25 },
                      { label: '50 rows', value: 50 },
                      { label: '100 rows', value: 100 },
                    ], 'Default table row pagination density.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <div className="flex items-center gap-2 text-[var(--muted)]">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] group-hover:text-purple-400 transition-colors">
                      <ListFilter className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-medium text-[var(--text)]">Items Per Page</span>
                  </div>
                  <div className="flex items-center gap-1 text-[var(--muted)] group-hover:text-purple-400 font-mono text-[11px]">
                    <span>{settings.general.itemsPerPage}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Enable Dark Mode */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-purple-500/10 flex items-center justify-center text-purple-400 shrink-0">
                      <Moon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Enable Dark Mode</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Apply dark theme across the platform
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.general.enableDarkMode}
                    onChange={(val) =>
                      patchSetting(
                        'general',
                        { enableDarkMode: val },
                        val ? 'Dark mode enabled' : 'Light mode enabled'
                      )
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CARD 2: Security Settings */}
        {showSection('security') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-emerald-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Security Settings</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold">
                  Zero Trust
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* 2FA */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Two-Factor Authentication (2FA)</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Require 2FA for all admin users
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.security.twoFactorAuth}
                    onChange={(val) =>
                      patchSetting('security', { twoFactorAuth: val }, 'Two-Factor Authentication updated')
                    }
                  />
                </div>

                {/* Session Timeout */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Session Timeout</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Auto logout after 30 minutes of inactivity
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor('Session Timeout', 'security', 'sessionTimeout', 'select', [
                        { label: '15 min', value: '15 min' },
                        { label: '30 min', value: '30 min' },
                        { label: '1 hour', value: '1 hour' },
                        { label: '4 hours', value: '4 hours' },
                        { label: '8 hours', value: '8 hours' },
                      ], 'Idle session expiration timeout period.')
                    }
                    className="px-2.5 py-1 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] hover:border-purple-400 hover:text-purple-400 transition-colors"
                  >
                    {settings.security.sessionTimeout}
                  </button>
                </div>

                {/* Password Policy */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Password Policy</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Enforce strong password policy
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.security.passwordPolicy}
                    onChange={(val) =>
                      patchSetting('security', { passwordPolicy: val }, 'Password policy updated')
                    }
                  />
                </div>

                {/* IP Allowlist */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <Network className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">IP Allowlist</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Restrict access to allowed IP addresses
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.security.ipAllowlist}
                    onChange={(val) =>
                      patchSetting('security', { ipAllowlist: val }, 'IP Allowlist restriction toggled')
                    }
                  />
                </div>

                {/* Login Attempt Limit */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <ShieldAlert className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Login Attempt Limit</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Block after 5 failed attempts
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor('Login Attempt Limit', 'security', 'loginAttemptLimit', 'select', [
                        { label: '3 Attempts', value: '3 Attempts' },
                        { label: '5 Attempts', value: '5 Attempts' },
                        { label: '10 Attempts', value: '10 Attempts' },
                      ], 'Maximum consecutive invalid logins before locking account.')
                    }
                    className="px-2.5 py-1 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] hover:border-purple-400 hover:text-purple-400 transition-colors"
                  >
                    {settings.security.loginAttemptLimit}
                  </button>
                </div>

                {/* Enable Audit Logging */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <ScrollText className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Enable Audit Logging</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Log all user activities and changes
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.security.enableAuditLogging}
                    onChange={(val) =>
                      patchSetting('security', { enableAuditLogging: val }, 'Audit logging preference saved')
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('Security Policies Matrix', 'security', 'passwordPolicy', 'info', undefined, 'All policies conform to ISO 27001 & SOC 2 compliance baselines. Active sessions automatically revoke upon permission downgrades.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Manage Security Policies</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}

        {/* CARD 3: Notification Settings */}
        {showSection('notifications') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-amber-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-amber-500/15 flex items-center justify-center text-amber-400">
                    <Bell className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Notification Settings</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                  Channels active
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* Email Notifications */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <Mail className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Email Notifications</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Send email alerts and updates
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifications.emailNotifications}
                    onChange={(val) =>
                      patchSetting('notifications', { emailNotifications: val }, 'Email notifications updated')
                    }
                  />
                </div>

                {/* SMS Notifications */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <MessageSquare className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">SMS Notifications</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Send SMS for critical alerts
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifications.smsNotifications}
                    onChange={(val) =>
                      patchSetting('notifications', { smsNotifications: val }, 'SMS alerts updated')
                    }
                  />
                </div>

                {/* Push Notifications */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <Smartphone className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Push Notifications</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Browser push notifications
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifications.pushNotifications}
                    onChange={(val) =>
                      patchSetting('notifications', { pushNotifications: val }, 'Push notifications updated')
                    }
                  />
                </div>

                {/* Daily Digest */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <MailCheck className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Daily Digest</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Daily summary of security events
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifications.dailyDigest}
                    onChange={(val) =>
                      patchSetting('notifications', { dailyDigest: val }, 'Daily digest setting saved')
                    }
                  />
                </div>

                {/* Weekly Reports */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded bg-[var(--panel-soft)] flex items-center justify-center text-[var(--muted-soft)] shrink-0">
                      <FileBarChart className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-medium text-[var(--text)]">Weekly Reports</div>
                      <div className="text-[10px] text-[var(--muted-soft)]">
                        Weekly security reports via email
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.notifications.weeklyReports}
                    onChange={(val) =>
                      patchSetting('notifications', { weeklyReports: val }, 'Weekly reports setting saved')
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('Configure Notification Dispatchers', 'notifications', 'emailNotifications', 'info', undefined, 'SMTP, Twilio SMS, and Webhook dispatch gateways are operational. Critical breach alarms bypass digest suppression.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Configure Notification Channels</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ─── 3. ROW 3: 4 CARDS ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* CARD 1: Data & Retention */}
        {showSection('retention') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-rose-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-rose-500/15 flex items-center justify-center text-rose-400">
                    <Database className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Data & Retention</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                  Lifecycle
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* Log Retention */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Log Retention Period', 'dataRetention', 'logRetentionPeriod', 'select', [
                      { label: '90 Days', value: '90 Days' },
                      { label: '180 Days', value: '180 Days' },
                      { label: '365 Days', value: '365 Days' },
                    ], 'Time before raw event logs are archived or deleted.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">Log Retention Period</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.dataRetention.logRetentionPeriod}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Alert Retention */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Alert Retention Period', 'dataRetention', 'alertRetentionPeriod', 'select', [
                      { label: '180 Days', value: '180 Days' },
                      { label: '365 Days', value: '365 Days' },
                      { label: '730 Days', value: '730 Days' },
                    ], 'Alert records persistence lifespan.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">Alert Retention Period</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.dataRetention.alertRetentionPeriod}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Scan Data Retention */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Scan Data Retention', 'dataRetention', 'scanDataRetention', 'select', [
                      { label: '30 Days', value: '30 Days' },
                      { label: '60 Days', value: '60 Days' },
                      { label: '90 Days', value: '90 Days' },
                      { label: '180 Days', value: '180 Days' },
                    ], 'Vulnerability scan payload storage duration.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">Scan Data Retention</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.dataRetention.scanDataRetention}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Report Retention */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Report Retention Period', 'dataRetention', 'reportRetentionPeriod', 'select', [
                      { label: '365 Days', value: '365 Days' },
                      { label: '730 Days', value: '730 Days' },
                      { label: '1095 Days', value: '1095 Days' },
                    ], 'Generated PDF / CSV reports storage duration.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">Report Retention Period</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.dataRetention.reportRetentionPeriod}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Auto Clean Old Data */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">Auto Clean Old Data</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      Automatically clean old data
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.dataRetention.autoCleanOldData}
                    onChange={(val) =>
                      patchSetting('dataRetention', { autoCleanOldData: val }, 'Auto clean schedule updated')
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('Data Retention & Pruning Engine', 'dataRetention', 'autoCleanOldData', 'info', undefined, 'Automated vacuuming executes every Sunday at 03:00 UTC. Compliance cold-storage mirrors are preserved.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Manage Data Retention</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}

        {/* CARD 2: API & Access */}
        {showSection('api') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-violet-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-violet-500/15 flex items-center justify-center text-violet-400">
                    <Code2 className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">API & Access</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                  Tokens
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* API Access */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">API Access</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">Enable API access</div>
                  </div>
                  <ToggleSwitch
                    checked={settings.apiAccess.apiAccess}
                    onChange={(val) =>
                      patchSetting('apiAccess', { apiAccess: val }, 'API access status toggled')
                    }
                  />
                </div>

                {/* API Rate Limit */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">API Rate Limit</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">1,000 requests per hour</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor('API Rate Limit', 'apiAccess', 'apiRateLimit', 'select', [
                        { label: '500 requests/hr', value: '500' },
                        { label: '1,000 requests/hr', value: '1,000' },
                        { label: '2,500 requests/hr', value: '2,500' },
                        { label: '5,000 requests/hr', value: '5,000' },
                      ], 'Requests per token before HTTP 429 throttling.')
                    }
                    className="px-2.5 py-1 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] hover:border-purple-400 hover:text-purple-400 transition-colors"
                  >
                    {settings.apiAccess.apiRateLimit}
                  </button>
                </div>

                {/* API Key Expiry */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('API Key Expiry', 'apiAccess', 'apiKeyExpiry', 'select', [
                      { label: '90 Days', value: '90 Days' },
                      { label: '180 Days', value: '180 Days' },
                      { label: '365 Days', value: '365 Days' },
                      { label: 'Never Expires', value: 'Never Expires' },
                    ], 'Default lifespan assigned to newly generated service keys.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">API Key Expiry</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.apiAccess.apiKeyExpiry}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Active API Keys */}
                <button
                  type="button"
                  onClick={() =>
                    openEditor('Active API Credentials', 'apiAccess', 'activeApiKeys', 'info', undefined, '12 service account keys are currently provisioned across SIEM, Sentinel, and OSINT integrations.')
                  }
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[var(--panel-soft)]/50 px-1 rounded transition-colors group"
                >
                  <span className="font-medium text-[var(--text)]">Active API Keys</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)] group-hover:text-purple-400">
                    <span>{settings.apiAccess.activeApiKeys}</span>
                    <ChevronRight className="w-3 h-3 text-[var(--muted-soft)]" />
                  </div>
                </button>

                {/* Webhook Signature Verification */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">Webhook Signature Verification</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      Verify webhook signatures
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.apiAccess.webhookSignatureVerification}
                    onChange={(val) =>
                      patchSetting(
                        'apiAccess',
                        { webhookSignatureVerification: val },
                        'Webhook verification status saved'
                      )
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('API Credentials & Rate Limiting', 'apiAccess', 'activeApiKeys', 'info', undefined, 'Manage programmatic keys, webhook endpoints, and per-token rate limits under the API Access module.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Manage API Keys</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}

        {/* CARD 3: System Preferences */}
        {showSection('system') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-cyan-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-cyan-500/15 flex items-center justify-center text-cyan-400">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">System Preferences</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel-soft)] text-[var(--muted)] border border-[var(--line)]">
                  Engine
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* Default Severity Threshold */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <span className="font-medium text-[var(--text)]">Default Severity Threshold</span>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor('Severity Threshold', 'systemPreferences', 'defaultSeverityThreshold', 'select', [
                        { label: 'Low', value: 'Low' },
                        { label: 'Medium', value: 'Medium' },
                        { label: 'High', value: 'High' },
                        { label: 'Critical', value: 'Critical' },
                      ], 'Minimum alert severity dispatched to emergency on-call channels.')
                    }
                    className="px-2.5 py-1 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] hover:border-purple-400 hover:text-purple-400 transition-colors"
                  >
                    {settings.systemPreferences.defaultSeverityThreshold}
                  </button>
                </div>

                {/* Auto Update Threat Feeds */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">Auto Update Threat Feeds</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      Automatically update threat intelligence
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.systemPreferences.autoUpdateThreatFeeds}
                    onChange={(val) =>
                      patchSetting('systemPreferences', { autoUpdateThreatFeeds: val }, 'Threat feed auto-update set')
                    }
                  />
                </div>

                {/* Enable Maintenance Mode */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">Enable Maintenance Mode</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      Temporarily disable platform access
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.systemPreferences.enableMaintenanceMode}
                    onChange={(val) => setConfirmMaintenance(val)}
                  />
                </div>

                {/* Maintenance Message */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div className="pr-2">
                    <div className="font-medium text-[var(--text)]">Maintenance Message</div>
                    <div className="text-[10px] text-[var(--muted-soft)] truncate max-w-[140px]">
                      {settings.systemPreferences.maintenanceMessage}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor(
                        'Maintenance Message',
                        'systemPreferences',
                        'maintenanceMessage',
                        'text',
                        undefined,
                        'Banner message presented to non-admin users during downtime.'
                      )
                    }
                    className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 shrink-0"
                  >
                    <span>Edit</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('Advanced System Diagnostics', 'systemPreferences', 'autoUpdateThreatFeeds', 'info', undefined, 'Threat feeds synchronize hourly against CISA, AlienVault OTX, and VirusTotal intelligence networks.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Advanced Preferences</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}

        {/* CARD 4: Backup & Recovery */}
        {showSection('backup') && (
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm flex flex-col justify-between transition-all hover:border-blue-500/20">
            <div>
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-500/15 flex items-center justify-center text-blue-400">
                    <ShieldCheck className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold text-[var(--text)] tracking-wide">Backup & Recovery</h3>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-semibold">
                  Protected
                </span>
              </div>

              <div className="divide-y divide-[var(--line)] text-xs">
                {/* Automatic Backups */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <div>
                    <div className="font-medium text-[var(--text)]">Automatic Backups</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      Daily automatic system backups
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={settings.backupRecovery.automaticBackups}
                    onChange={(val) =>
                      patchSetting('backupRecovery', { automaticBackups: val }, 'Automatic backup policy updated')
                    }
                  />
                </div>

                {/* Backup Frequency */}
                <div className="py-2.5 flex items-center justify-between px-1 hover:bg-[var(--panel-soft)]/30 rounded transition-colors">
                  <span className="font-medium text-[var(--text)]">Backup Frequency</span>
                  <button
                    type="button"
                    onClick={() =>
                      openEditor('Backup Frequency', 'backupRecovery', 'backupFrequency', 'select', [
                        { label: 'Hourly', value: 'Hourly' },
                        { label: 'Daily', value: 'Daily' },
                        { label: 'Weekly', value: 'Weekly' },
                      ], 'Snapshot interval for MongoDB database & object storage.')
                    }
                    className="px-2.5 py-1 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] font-mono text-[var(--text)] hover:border-purple-400 hover:text-purple-400 transition-colors"
                  >
                    {settings.backupRecovery.backupFrequency}
                  </button>
                </div>

                {/* Last Backup */}
                <div className="py-2 flex items-center justify-between px-1">
                  <div>
                    <div className="font-medium text-[var(--text)]">Last Backup</div>
                    <div className="text-[10px] text-[var(--muted-soft)]">
                      {settings.backupRecovery.lastBackupTime}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{settings.backupRecovery.lastBackupStatus}</span>
                  </span>
                </div>

                {/* Backup Size */}
                <div className="w-full py-2 flex items-center justify-between px-1 rounded">
                  <span className="font-medium text-[var(--text)]">Backup Size</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)]">
                    <span>{settings.backupRecovery.backupSize}</span>
                  </div>
                </div>

                {/* Restore Point */}
                <div className="w-full py-2 flex items-center justify-between px-1 rounded">
                  <span className="font-medium text-[var(--text)]">Restore Point</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-[var(--muted)]">
                    <span>{settings.backupRecovery.restorePoint}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--line)] mt-2">
              <button
                type="button"
                onClick={() =>
                  openEditor('Snapshot Disaster Recovery', 'backupRecovery', 'automaticBackups', 'info', undefined, 'Snapshots are replicated across AWS us-east-1 and eu-west-1. Restoration takes under 4 minutes.')
                }
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 group"
              >
                <span>Manage Backups</span>
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ─── 4. ENTERPRISE COMPLIANCE & SECURITY GUIDANCE ───────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
        {/* Compliance 1 */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm space-y-1.5 transition-all hover:border-purple-500/30">
          <div className="flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-purple-400" />
            <h4 className="text-xs font-bold text-[var(--text)]">Immutable Audit Ledger</h4>
          </div>
          <p className="text-[11px] text-[var(--muted)] leading-relaxed">
            All configuration updates, 2FA modifications, and API token generations are hashed and permanently recorded in the immutable audit log.
          </p>
          <div className="pt-1">
            <a
              href="/admin/audit-logs"
              className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
            >
              <span>View Audit Logs</span>
              <ChevronRight className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Compliance 2 */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm space-y-1.5 transition-all hover:border-emerald-500/30">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h4 className="text-xs font-bold text-[var(--text)]">Zero-Trust Access Control</h4>
          </div>
          <p className="text-[11px] text-[var(--muted)] leading-relaxed">
            Changes to authentication rules, session expiry, or IP allowlists take instantaneous effect across all concurrent admin and LEW sessions.
          </p>
          <div className="pt-1">
            <a
              href="/admin/roles"
              className="text-[11px] font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1"
            >
              <span>Review Role Permissions</span>
              <ChevronRight className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Compliance 3 */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-3.5 shadow-sm space-y-1.5 transition-all hover:border-blue-500/30">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-blue-400" />
            <h4 className="text-xs font-bold text-[var(--text)]">High Availability & DR</h4>
          </div>
          <p className="text-[11px] text-[var(--muted)] leading-relaxed">
            Daily automated recovery snapshots are encrypted with AES-256 and verified through automated cold-start test suites every week.
          </p>
          <div className="pt-1">
            <button
              type="button"
              disabled
              title="Not available yet"
              className="text-[11px] font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed flex items-center gap-1"
            >
              <span>Not available yet</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 5. EDIT VALUE & INFO MODAL ─────────────────────────────────────── */}
      {editModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-purple-500/15 flex items-center justify-center text-purple-400">
                  <Sliders className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-[var(--text)]">{editModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editModal.description && (
              <div className="p-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--muted)] flex items-start gap-2">
                <Info className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{editModal.description}</span>
              </div>
            )}

            {editModal.type !== 'info' ? (
              <div>
                <label className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                  Configuration Setting
                </label>
                {editModal.type === 'select' && editModal.options ? (
                  <select
                    value={modalValue}
                    onChange={(e) => setModalValue(e.target.value)}
                    className="w-full h-10 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-3 focus:outline-none focus:border-purple-500 font-mono transition-colors"
                  >
                    {editModal.options.map((opt) => (
                      <option key={String(opt.value)} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={modalValue}
                    onChange={(e) => setModalValue(e.target.value)}
                    className="w-full h-10 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-3 focus:outline-none focus:border-purple-500 font-mono transition-colors"
                  />
                )}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-3.5 py-2 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs font-medium text-[var(--text)] hover:bg-[var(--line)] transition-colors"
              >
                {editModal.type === 'info' ? 'Close' : 'Cancel'}
              </button>
              {editModal.type !== 'info' && isSuperAdmin && (
                <button
                  type="button"
                  onClick={handleSaveModal}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 transition-all"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmMaintenance !== null && (
        <ConfirmDialog
          open
          title={confirmMaintenance ? 'Enable Maintenance Mode' : 'Disable Maintenance Mode'}
          message={
            confirmMaintenance
              ? 'Enabling maintenance mode restricts non-admin access across BreachRadar. Continue?'
              : 'Disable maintenance mode and restore normal platform access?'
          }
          confirmLabel={confirmMaintenance ? 'Enable Maintenance' : 'Disable Maintenance'}
          danger={confirmMaintenance}
          onConfirm={async () => {
            const nextVal = confirmMaintenance;
            setConfirmMaintenance(null);
            await patchSetting('systemPreferences', { enableMaintenanceMode: nextVal }, 'Maintenance mode updated');
          }}
          onCancel={() => setConfirmMaintenance(null)}
        />
      )}

      {/* ─── 6. TOAST NOTIFICATION ──────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="font-medium">{toast}</span>
        </div>
      )}
    </div>
  );
};
