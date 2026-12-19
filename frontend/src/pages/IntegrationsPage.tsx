import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Blocks,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  KeyRound,
  Loader2,
  Mail,
  Pencil,
  Play,
  Plus,
  Power,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Webhook,
  X,
  XCircle,
} from 'lucide-react';
import {
  CreateIntegrationInput,
  DeliveryLogDto,
  DeliveryLogListResponse,
  IntegrationDto,
  IntegrationType,
  TestIntegrationResponse,
} from '@breachradar/shared';
import { integrationService } from '../services/integrationService';

interface UnsupportedConnector {
  name: string;
  category: string;
  desc: string;
}

const UNSUPPORTED_CONNECTORS: UnsupportedConnector[] = [
  {
    name: 'Microsoft Teams',
    category: 'ChatOps',
    desc: 'Direct Microsoft Teams workflow / connector delivery is planned.',
  },
  {
    name: 'Splunk SIEM',
    category: 'SIEM / Log Mgmt',
    desc: 'Native HEC connector not available yet; use Generic HTTPS Webhook to bridge events.',
  },
  {
    name: 'Microsoft Sentinel',
    category: 'Cloud SIEM',
    desc: 'Native Azure Sentinel data connector not available yet.',
  },
  {
    name: 'Jira Software',
    category: 'Ticket System',
    desc: 'Automated Jira incident issue creation is not available yet.',
  },
];

const INTEGRATION_TYPE_LABELS: Record<IntegrationType, string> = {
  email: 'Email Summary',
  webhook: 'Generic Webhook',
  slack: 'Slack Webhook',
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Never';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleString();
}

export const IntegrationsPage: React.FC = () => {
  const [integrations, setIntegrations] = useState<IntegrationDto[]>([]);
  const [total, setTotal] = useState(0);
  const [maxLimit, setMaxLimit] = useState(2);
  const [queueAvailable, setQueueAvailable] = useState(true);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IntegrationDto | null>(null);
  const [formType, setFormType] = useState<IntegrationType>('slack');
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSecret, setFormSecret] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // One-time signing secret banner after creating webhook without manual secret
  const [revealedSecret, setRevealedSecret] = useState<{
    integrationName: string;
    secret: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Signature verification guide modal / toggle
  const [showSigGuide, setShowSigGuide] = useState(false);

  // Per-integration action & test states
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, TestIntegrationResponse>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Delivery history modal state
  const [historyTarget, setHistoryTarget] = useState<IntegrationDto | null>(null);
  const [historyData, setHistoryData] = useState<DeliveryLogListResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);

  const fetchIntegrations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await integrationService.listIntegrations();
      setIntegrations(data.integrations);
      setTotal(data.total);
      setMaxLimit(data.maxLimit);
      setQueueAvailable(data.queueAvailable);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load integrations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIntegrations();
  }, [fetchIntegrations]);

  const loadDeliveryHistory = useCallback(async (item: IntegrationDto, page = 1) => {
    setHistoryTarget(item);
    setHistoryPage(page);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await integrationService.listDeliveries(item.id, page, 12);
      setHistoryData(res);
    } catch (err: any) {
      setHistoryError(err?.message || 'Failed to fetch delivery history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const openCreateModal = (defaultType: IntegrationType = 'slack') => {
    setEditingItem(null);
    setFormType(defaultType);
    setFormName('');
    setFormUrl('');
    setFormSecret('');
    setFormEnabled(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: IntegrationDto) => {
    setEditingItem(item);
    setFormType(item.type);
    setFormName(item.name);
    setFormUrl('');
    setFormSecret('');
    setFormEnabled(item.enabled);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setActionError(null);

    try {
      if (editingItem) {
        const updatePayload: any = {
          name: formName.trim(),
          enabled: formEnabled,
        };
        if (editingItem.type !== 'email' && formUrl.trim()) {
          updatePayload.webhookUrl = formUrl.trim();
        }
        if (editingItem.type === 'webhook' && formSecret.trim()) {
          updatePayload.secret = formSecret.trim();
        }
        await integrationService.updateIntegration(editingItem.id, updatePayload);
      } else {
        const createPayload: CreateIntegrationInput = {
          type: formType,
          name: formName.trim(),
          enabled: formEnabled,
        };
        if (formType !== 'email') {
          createPayload.webhookUrl = formUrl.trim();
        }
        if (formType === 'webhook' && formSecret.trim()) {
          createPayload.secret = formSecret.trim();
        }
        const created = await integrationService.createIntegration(createPayload);
        if (created.generatedSecret) {
          setRevealedSecret({
            integrationName: created.integration.name,
            secret: created.generatedSecret,
          });
          setCopiedSecret(false);
        }
      }

      setModalOpen(false);
      await fetchIntegrations();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save integration.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEnabled = async (item: IntegrationDto) => {
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    setActionError(null);
    try {
      if (item.enabled) {
        await integrationService.disableIntegration(item.id);
      } else {
        await integrationService.enableIntegration(item.id);
      }
      await fetchIntegrations();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update integration state.');
    } finally {
      setBusyIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleSendTest = async (item: IntegrationDto) => {
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    setActionError(null);
    try {
      const result = await integrationService.testIntegration(item.id);
      setTestResults((prev) => ({ ...prev, [item.id]: result }));
      setQueueAvailable(result.queueAvailable);
      await fetchIntegrations();
      if (historyTarget?.id === item.id) {
        await loadDeliveryHistory(item, 1);
      }
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [item.id]: {
          success: false,
          status: 'failed',
          message: err?.message || 'Test delivery failed.',
          httpStatus: null,
          queueAvailable,
        },
      }));
    } finally {
      setBusyIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleDelete = async (id: string) => {
    setBusyIds((prev) => ({ ...prev, [id]: true }));
    setActionError(null);
    try {
      await integrationService.deleteIntegration(id);
      setConfirmDeleteId(null);
      if (historyTarget?.id === id) {
        setHistoryTarget(null);
      }
      await fetchIntegrations();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete integration.');
    } finally {
      setBusyIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const copySigningSecret = async () => {
    if (!revealedSecret) return;
    try {
      await navigator.clipboard.writeText(revealedSecret.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2500);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const renderStatusBadge = (item: IntegrationDto) => {
    if (item.status === 'active') {
      return (
        <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <CheckCircle2 className="w-3 h-3 mr-1" />
          Active
        </span>
      );
    }
    if (item.status === 'failing') {
      return (
        <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20">
          <ShieldAlert className="w-3 h-3 mr-1" />
          Failing ({item.consecutiveFailures} failures)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-dark-border">
        <Power className="w-3 h-3 mr-1" />
        Disabled
      </span>
    );
  };

  const renderDeliveryBadge = (log: DeliveryLogDto) => {
    if (log.status === 'sent') {
      return (
        <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <CheckCircle2 className="w-3 h-3 mr-1" />
          Sent {log.httpStatus ? `(${log.httpStatus})` : ''}
        </span>
      );
    }
    if (log.status === 'queued') {
      return (
        <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
          <Clock className="w-3 h-3 mr-1" />
          Queued (Attempt {log.attempt}/{log.maxAttempts})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20">
        <XCircle className="w-3 h-3 mr-1" />
        Failed {log.httpStatus ? `(${log.httpStatus})` : ''}
      </span>
    );
  };

  const renderTypeIcon = (type: IntegrationType) => {
    if (type === 'email') return <Mail className="w-4 h-4 text-brand-400" />;
    if (type === 'slack') return <Bell className="w-4 h-4 text-brand-400" />;
    return <Webhook className="w-4 h-4 text-brand-400" />;
  };

  const atLimit = total >= maxLimit;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-100">Alert & Webhook Integrations</h1>
          <p className="text-xs text-slate-400 mt-1">
            Deliver consolidated scan summaries to Email, Generic HTTPS Webhooks, or Slack Incoming Webhooks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-mono px-2.5 py-1.5 rounded-lg bg-slate-900 border border-dark-border text-slate-300">
            {total} / {maxLimit} used
          </span>

          <button
            onClick={() => setShowSigGuide((prev) => !prev)}
            className="inline-flex items-center space-x-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 transition-colors"
          >
            <KeyRound className="w-3.5 h-3.5 text-brand-400" />
            <span>Webhook Verification</span>
          </button>

          <button
            onClick={() => openCreateModal('slack')}
            disabled={atLimit}
            className="inline-flex items-center space-x-1.5 py-2 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{atLimit ? 'Plan Limit Reached' : 'Add Integration'}</span>
          </button>
        </div>
      </div>

      {/* Redis Queue Unavailable Notice */}
      {!queueAvailable && (
        <div className="glass-panel p-4 border-amber-500/40 bg-amber-500/5 flex items-start space-x-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wide">
              Queue Unavailable (Redis Offline)
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              The background delivery queue is currently unreachable. Test deliveries and automatic background
              notifications cannot be queued until Redis reconnects. Any missed attempts are recorded honestly as
              failed in delivery history.
            </p>
          </div>
        </div>
      )}

      {/* One-time Auto-generated Signing Secret Notice */}
      {revealedSecret && (
        <div className="glass-panel p-4 border-emerald-500/40 bg-emerald-500/5 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start space-x-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-bold text-emerald-300 uppercase tracking-wide">
                  Signing Secret Generated for "{revealedSecret.integrationName}"
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Copy this HMAC-SHA256 signing secret now. For security, BreachRadar encrypts it at rest and
                  will never display the full secret again.
                </p>
              </div>
            </div>
            <button
              onClick={() => setRevealedSecret(null)}
              className="text-slate-400 hover:text-slate-200"
              aria-label="Dismiss secret notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 bg-slate-950/80 border border-dark-border rounded-lg px-3 py-2">
            <code className="text-xs font-mono text-emerald-300 break-all">{revealedSecret.secret}</code>
            <button
              onClick={copySigningSecret}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 shrink-0"
            >
              {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Delivery Guarantees Banner */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-400">
        <div className="space-y-1">
          <p className="text-slate-200 font-semibold">Privacy & Noise-Control Guarantees</p>
          <p>
            Scans send at most one consolidated summary per run per enabled integration (initial baseline findings
            are grouped together). Email addresses are masked in every payload and log, and webhook URLs must use
            HTTPS on public hosts (SSRF-guarded).
          </p>
        </div>
        <button
          onClick={fetchIntegrations}
          disabled={loading}
          className="inline-flex items-center space-x-1.5 py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 shrink-0 self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Collapsible Webhook Signature Verification Guide */}
      {showSigGuide && (
        <div className="glass-panel p-5 space-y-3 border-brand-500/30">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100">Verifying Generic Webhook Signatures (HMAC-SHA256)</h2>
            <button
              onClick={() => setShowSigGuide(false)}
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Every signed webhook delivery includes <code className="text-slate-200">X-BreachRadar-Timestamp</code>{' '}
            (Unix epoch seconds) and <code className="text-slate-200">X-BreachRadar-Signature</code> (
            <code className="text-slate-200">v1=&lt;hex&gt;</code>). Reject requests older than 5 minutes to prevent
            replay attacks, then compute HMAC-SHA256 over{' '}
            <code className="text-slate-200">{'`${timestamp}.${rawJsonBody}`'}</code> and compare using constant-time
            equality:
          </p>
          <pre className="bg-slate-950/90 border border-dark-border rounded-lg p-3 text-[11px] font-mono text-slate-300 overflow-x-auto">
{`const ts = req.headers['x-breachradar-timestamp'];
const sig = req.headers['x-breachradar-signature'];
if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 300) return res.status(401).end();

const expected = 'v1=' + crypto
  .createHmac('sha256', process.env.BREACHRADAR_WEBHOOK_SECRET)
  .update(\`\${ts}.\${rawBodyString}\`, 'utf8')
  .digest('hex');

const valid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));`}
          </pre>
        </div>
      )}

      {/* Action / Load Error */}
      {(loadError || actionError) && (
        <div className="glass-panel p-4 border-red-500/40 bg-red-500/5 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-xs text-red-300">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{loadError || actionError}</span>
          </div>
          {loadError && (
            <button
              onClick={fetchIntegrations}
              className="px-2.5 py-1 rounded bg-slate-900 border border-dark-border text-xs text-slate-200"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Configured Integrations List */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
          Configured Integrations
        </h2>

        {loading ? (
          <div className="glass-panel p-10 flex flex-col items-center justify-center space-y-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-brand-400" />
            <span className="text-xs">Loading your alert integrations...</span>
          </div>
        ) : integrations.length === 0 ? (
          <div className="glass-panel p-8 text-center space-y-4">
            <div className="w-10 h-10 rounded-full bg-slate-900 border border-dark-border flex items-center justify-center mx-auto">
              <Blocks className="w-5 h-5 text-brand-400" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-sm font-bold text-slate-100">No integrations configured yet</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Add an Email, Generic HTTPS Webhook, or Slack Incoming Webhook integration to receive consolidated
                exposure summaries when watchlist scans complete.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => openCreateModal('slack')}
                className="inline-flex items-center space-x-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200"
              >
                <Bell className="w-3.5 h-3.5 text-brand-400" />
                <span>Add Slack Webhook</span>
              </button>
              <button
                onClick={() => openCreateModal('webhook')}
                className="inline-flex items-center space-x-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200"
              >
                <Webhook className="w-3.5 h-3.5 text-brand-400" />
                <span>Add Generic Webhook</span>
              </button>
              <button
                onClick={() => openCreateModal('email')}
                className="inline-flex items-center space-x-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200"
              >
                <Mail className="w-3.5 h-3.5 text-brand-400" />
                <span>Add Email Channel</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations.map((item) => {
              const isBusy = Boolean(busyIds[item.id]);
              const lastTest = testResults[item.id];
              const isDeleting = confirmDeleteId === item.id;

              return (
                <div key={item.id} className="glass-panel p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        <div className="p-2 rounded-lg bg-slate-900 border border-dark-border">
                          {renderTypeIcon(item.type)}
                        </div>
                        <div>
                          <span className="text-[10px] font-mono font-semibold text-brand-400 uppercase block">
                            {INTEGRATION_TYPE_LABELS[item.type]}
                          </span>
                          <h3 className="text-base font-bold text-slate-100 leading-tight">{item.name}</h3>
                        </div>
                      </div>
                      {renderStatusBadge(item)}
                    </div>

                    <div className="space-y-1.5 text-xs bg-slate-950/60 border border-dark-border rounded-lg p-3">
                      {item.type === 'email' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Recipient (Masked)</span>
                          <span className="font-mono text-slate-200">
                            {item.configHint.maskedEmail || 'Account email'}
                          </span>
                        </div>
                      )}

                      {item.type !== 'email' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Endpoint</span>
                          <span className="font-mono text-slate-200 truncate max-w-[230px]">
                            {item.configHint.maskedUrl || '[masked]'}
                          </span>
                        </div>
                      )}

                      {item.type === 'webhook' && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">HMAC Secret</span>
                          <span className="font-mono text-slate-200">
                            {item.configHint.hasSecret
                              ? item.configHint.maskedSecret || 'Configured'
                              : 'None'}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400">Last Delivery</span>
                        <span className="text-slate-300">{formatDateTime(item.lastDeliveryAt)}</span>
                      </div>
                    </div>

                    {item.status === 'failing' && (
                      <div className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                        Automatic deliveries paused after {item.consecutiveFailures} consecutive failures. Update the
                        endpoint or run a successful test delivery to reactivate.
                      </div>
                    )}

                    {lastTest && (
                      <div
                        className={`text-[11px] rounded-lg px-3 py-2 border ${
                          lastTest.success
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                            : 'bg-red-500/10 border-red-500/20 text-red-300'
                        }`}
                      >
                        <div className="font-semibold">
                          Test status: {lastTest.status.toUpperCase()}
                          {lastTest.httpStatus ? ` (HTTP ${lastTest.httpStatus})` : ''}
                        </div>
                        <div className="mt-0.5">{lastTest.message}</div>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="space-y-2 pt-1">
                    {isDeleting ? (
                      <div className="flex items-center justify-between gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                        <span className="text-[11px] text-red-200">Delete integration & history?</span>
                        <div className="flex items-center space-x-1.5">
                          <button
                            onClick={() => handleDelete(item.id)}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-[11px] font-semibold text-white"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={isBusy}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <button
                          onClick={() => handleSendTest(item)}
                          disabled={isBusy}
                          className="inline-flex items-center justify-center space-x-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5 text-brand-400" />
                          )}
                          <span>Send Test</span>
                        </button>

                        <button
                          onClick={() => loadDeliveryHistory(item, 1)}
                          disabled={isBusy}
                          className="inline-flex items-center justify-center space-x-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 transition-colors"
                        >
                          <History className="w-3.5 h-3.5 text-slate-400" />
                          <span>History</span>
                        </button>

                        <button
                          onClick={() => openEditModal(item)}
                          disabled={isBusy}
                          className="inline-flex items-center justify-center space-x-1 py-1.5 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-400" />
                          <span>Edit</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleToggleEnabled(item)}
                            disabled={isBusy}
                            title={item.enabled ? 'Disable integration' : 'Enable integration'}
                            className="flex-1 inline-flex items-center justify-center space-x-1 py-1.5 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
                          >
                            {item.enabled ? (
                              <Power className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <span>{item.enabled ? 'Disable' : 'Enable'}</span>
                          </button>

                          <button
                            onClick={() => setConfirmDeleteId(item.id)}
                            disabled={isBusy}
                            aria-label={`Delete ${item.name}`}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-500/10 border border-dark-border hover:border-red-500/30 text-slate-400 hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Honest Unsupported Connectors Section */}
      <div className="space-y-3 pt-2">
        <div>
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
            Not Available Yet
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Direct SIEM and ticketing integrations below are not supported yet. Use Generic HTTPS Webhook or Slack
            Incoming Webhook above to route alerts today.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {UNSUPPORTED_CONNECTORS.map((connector) => (
            <div key={connector.name} className="glass-panel p-5 flex flex-col justify-between space-y-3 opacity-80">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-slate-400 uppercase">
                    {connector.category}
                  </span>
                  <span className="inline-flex items-center text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-dark-border">
                    Not available yet
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-200">{connector.name}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{connector.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add / Edit Integration Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-100">
                {editingItem ? `Edit ${editingItem.name}` : 'Add Alert Integration'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="space-y-4">
              {!editingItem && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Channel Type</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['slack', 'webhook', 'email'] as IntegrationType[]).map((t) => (
                      <button
                        type="button"
                        key={t}
                        onClick={() => setFormType(t)}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors ${
                          formType === t
                            ? 'bg-brand-600/20 border-brand-500 text-brand-300'
                            : 'bg-slate-900 border-dark-border text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {renderTypeIcon(t)}
                        <span>{t === 'email' ? 'Email' : t === 'slack' ? 'Slack' : 'Webhook'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Integration Name</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={
                    formType === 'slack'
                      ? 'SOC Slack Channel'
                      : formType === 'webhook'
                        ? 'Security Webhook Collector'
                        : 'Primary Security Inbox'
                  }
                  className="w-full rounded-lg bg-slate-950 border border-dark-border px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-brand-500"
                />
              </div>

              {formType !== 'email' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {formType === 'slack' ? 'Slack Incoming Webhook URL' : 'HTTPS Webhook URL'}
                  </label>
                  <input
                    type="url"
                    required={!editingItem}
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder={
                      editingItem
                        ? `Leave blank to keep ${editingItem.configHint.maskedUrl || 'current URL'}`
                        : formType === 'slack'
                          ? 'https://hooks.slack.com/services/...'
                          : 'https://your-collector.example.com/webhooks/breachradar'
                    }
                    className="w-full rounded-lg bg-slate-950 border border-dark-border px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-brand-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    {formType === 'slack'
                      ? 'Must be an HTTPS URL hosted on hooks.slack.com.'
                      : 'HTTPS only (port 443). Private, loopback, and metadata IPs are blocked.'}
                  </p>
                </div>
              )}

              {formType === 'webhook' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    HMAC Signing Secret (Optional)
                  </label>
                  <input
                    type="password"
                    minLength={8}
                    maxLength={256}
                    value={formSecret}
                    onChange={(e) => setFormSecret(e.target.value)}
                    placeholder={
                      editingItem
                        ? `Leave blank to keep ${editingItem.configHint.maskedSecret || 'existing secret'}`
                        : 'Leave blank to auto-generate a secure whsec_ secret'
                    }
                    className="w-full rounded-lg bg-slate-950 border border-dark-border px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-brand-500"
                  />
                </div>
              )}

              {formType === 'email' && (
                <div className="rounded-lg bg-slate-950/70 border border-dark-border p-3 text-xs text-slate-300">
                  Sends consolidated scan summaries to your verified BreachRadar account email (respecting your account
                  notification preference). Recipient addresses are masked in logs.
                </div>
              )}

              <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                  className="rounded border-dark-border bg-slate-950"
                />
                <span>Enable delivery immediately</span>
              </label>

              {formError && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                  className="py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-dark-border text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center space-x-1.5 py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-500 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingItem ? 'Save Changes' : 'Create Integration'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delivery History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel w-full max-w-2xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-100">
                  Delivery History — {historyTarget.name}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Logs are retained for 30 days. URLs, tokens, and email addresses are never stored or logged in
                  plaintext.
                </p>
              </div>
              <button
                onClick={() => setHistoryTarget(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {historyLoading ? (
                <div className="py-10 flex items-center justify-center space-x-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-brand-400" />
                  <span>Loading delivery records...</span>
                </div>
              ) : historyError ? (
                <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  {historyError}
                </div>
              ) : !historyData || historyData.deliveries.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No delivery attempts recorded yet for this integration.
                </div>
              ) : (
                historyData.deliveries.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg bg-slate-950/70 border border-dark-border p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center space-x-2">
                        {renderDeliveryBadge(log)}
                        <span className="font-mono text-[11px] text-slate-300">
                          {log.isTest ? 'TEST EVENT' : log.eventType}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">{formatDateTime(log.createdAt)}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>Attempt: {log.attempt} / {log.maxAttempts}</span>
                      {log.alertScanRef && <span className="font-mono">Ref: {log.alertScanRef}</span>}
                    </div>

                    {log.error && (
                      <div className="text-[11px] text-red-300 bg-red-500/10 border border-red-500/20 rounded px-2.5 py-1.5 break-words">
                        {log.error}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {historyData && historyData.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-dark-border text-xs text-slate-400">
                <span>
                  Page {historyData.page} of {historyData.totalPages} ({historyData.total} records)
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    disabled={historyPage <= 1 || historyLoading}
                    onClick={() => loadDeliveryHistory(historyTarget, historyPage - 1)}
                    className="px-2.5 py-1 rounded bg-slate-900 border border-dark-border text-slate-200 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={historyPage >= historyData.totalPages || historyLoading}
                    onClick={() => loadDeliveryHistory(historyTarget, historyPage + 1)}
                    className="px-2.5 py-1 rounded bg-slate-900 border border-dark-border text-slate-200 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
