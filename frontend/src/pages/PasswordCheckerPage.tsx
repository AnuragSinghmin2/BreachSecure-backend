import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { passwordService, PasswordAuditResult } from '../services/passwordService';
import type { PasswordAuditRecord } from '@breachradar/shared';
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Copy,
  Sparkles,
  ArrowRight,
  Shield,
  Database,
  Search,
  Check,
  Info,
  X,
  Zap,
  Cpu,
  Globe,
  Terminal,
  Activity,
  History,
} from 'lucide-react';

// Small local heuristic list for immediate client-side strength penalty before API check
const COMMON_PASSWORDS = [
  '123456',
  'password',
  '123456789',
  '12345678',
  '12345',
  '111111',
  '1234567',
  'sunshine',
  'qwerty',
  'iloveyou',
  'admin',
  'welcome',
  'p@ssword123!',
  'password123',
  'letmein',
  'monkey',
  'dragon',
  'master',
];

function estimateCrackTime(
  entropyBits: number,
  guessesPerSecond: number,
  isImmediate: boolean
): string {
  if (isImmediate || entropyBits <= 0) return 'Instantly';
  const averageGuesses = Math.pow(2, entropyBits - 1);
  const seconds = averageGuesses / guessesPerSecond;

  if (!Number.isFinite(seconds) || seconds >= 31536000 * 1_000_000) {
    return '1,000,000+ Years';
  }
  if (seconds < 1) return '< 1 Second';
  if (seconds < 60) return `${Math.round(seconds)} Seconds`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} Minutes`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} Hours`;
  if (seconds < 2592000) return `${Math.round(seconds / 86400)} Days`;
  if (seconds < 31536000) return `${Math.round(seconds / 2592000)} Months`;
  return `${Math.round(seconds / 31536000).toLocaleString()} Years`;
}

export const PasswordCheckerPage: React.FC = () => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [hasTested, setHasTested] = useState(false);
  const [checkResult, setCheckResult] = useState<PasswordAuditResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [history, setHistory] = useState<PasswordAuditRecord[]>([]);
  const [copied, setCopied] = useState(false);

  // Password Generator state
  const [showGeneratorModal, setShowGeneratorModal] = useState(false);
  const [genLength, setGenLength] = useState(18);
  const [genIncludeUpper, setGenIncludeUpper] = useState(true);
  const [genIncludeLower, setGenIncludeLower] = useState(true);
  const [genIncludeNumbers, setGenIncludeNumbers] = useState(true);
  const [genIncludeSymbols, setGenIncludeSymbols] = useState(true);
  const [genGenerated, setGenGenerated] = useState('');

  // Fetch lightweight audit history on mount
  useEffect(() => {
    let isMounted = true;
    passwordService
      .getHistory()
      .then((data) => {
        if (isMounted) setHistory(data);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  // Real-time Strength Metrics Calculation
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);

  const passedCriteriaCount = [
    hasMinLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
  ].filter(Boolean).length;

  // Entropy calculation
  const poolSize = useMemo(() => {
    let pool = 0;
    if (hasLower) pool += 26;
    if (hasUpper) pool += 26;
    if (hasNumber) pool += 10;
    if (hasSpecial) pool += 33;
    return pool;
  }, [hasLower, hasUpper, hasNumber, hasSpecial]);

  const entropyBits = useMemo(() => {
    if (!password || poolSize === 0) return 0;
    return Math.round(password.length * Math.log2(poolSize) * 10) / 10;
  }, [password, poolSize]);

  const isCommonPassword = useMemo(
    () => COMMON_PASSWORDS.includes(password.toLowerCase()),
    [password]
  );

  // Overall Strength Score (0 to 100)
  const strengthScore = useMemo(() => {
    if (!password) return 0;
    if (isCommonPassword) return Math.min(22, password.length * 2);

    let score = (passedCriteriaCount / 5) * 60;
    if (password.length >= 12) score += 20;
    if (password.length >= 16) score += 20;
    else if (password.length > 8) score += (password.length - 8) * 2.5;

    return Math.min(100, Math.round(score));
  }, [password, isCommonPassword, passedCriteriaCount]);

  // Real exposure metrics
  const isExposed = checkResult ? checkResult.isPwned : false;
  const breachCount = checkResult ? checkResult.breachCount : 0;
  const hashPrefix = checkResult ? checkResult.prefix : '';

  let strengthLabel = 'Not Entered';
  let badgeColor = 'text-[var(--muted)] bg-[var(--panel-soft)] border-[var(--line)]';

  if (password) {
    if (strengthScore >= 80) {
      strengthLabel = 'Very Strong';
      badgeColor = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25';
    } else if (strengthScore >= 60) {
      strengthLabel = 'Strong';
      badgeColor = 'text-teal-400 bg-teal-500/10 border-teal-500/25';
    } else if (strengthScore >= 40) {
      strengthLabel = 'Moderate';
      badgeColor = 'text-amber-400 bg-amber-500/10 border-amber-500/25';
    } else if (strengthScore >= 20) {
      strengthLabel = 'Weak';
      badgeColor = 'text-orange-400 bg-orange-500/10 border-orange-500/25';
    } else {
      strengthLabel = 'Critical / Very Weak';
      badgeColor = 'text-rose-400 bg-rose-500/10 border-rose-500/25';
    }
  }

  const isImmediateCrack = !password || isCommonPassword || (hasTested && isExposed);
  const crackTimeDesktop = useMemo(
    () => estimateCrackTime(entropyBits, 1e7, isImmediateCrack),
    [entropyBits, isImmediateCrack]
  );
  const crackTimeGPU = useMemo(
    () => estimateCrackTime(entropyBits, 1e11, isImmediateCrack),
    [entropyBits, isImmediateCrack]
  );

  const exposureGaugePercent = useMemo(() => {
    if (!isExposed || breachCount <= 0) return 0;
    return Math.min(100, Math.max(15, Math.round(Math.log10(breachCount + 1) * 16)));
  }, [isExposed, breachCount]);

  // Local strength estimate improvement tips
  const improvementTips = useMemo(() => {
    if (!password) return [];
    const tips: { text: string; severity: 'critical' | 'warning' | 'good' }[] = [];
    if (hasTested && isExposed) {
      tips.push({
        text: `CRITICAL: Appeared ${breachCount.toLocaleString()} times in known leaked passwords. Do not use this password!`,
        severity: 'critical',
      });
    }
    if (password.length < 14) {
      tips.push({
        text: `Increase length: Currently ${password.length} characters. NIST recommends 14-16+ characters.`,
        severity: 'warning',
      });
    }
    if (!hasUpper || !hasLower) {
      tips.push({
        text: 'Add mixed case: Combine both uppercase (A-Z) and lowercase (a-z) letters.',
        severity: 'warning',
      });
    }
    if (!hasNumber) {
      tips.push({
        text: 'Include digits: Add numbers (0-9) to defend against dictionary attacks.',
        severity: 'warning',
      });
    }
    if (!hasSpecial) {
      tips.push({
        text: 'Include symbols: Add special characters (!@#$%^&*) to expand search space.',
        severity: 'warning',
      });
    }
    if (/(.)\1{2,}/.test(password)) {
      tips.push({
        text: 'Avoid character repetition: Repeating sequences (e.g. "aaa", "111") lower entropy.',
        severity: 'warning',
      });
    }
    if (/012|123|234|345|456|567|678|789|abc|bcd|cde|def|qwer|asdf/i.test(password)) {
      tips.push({
        text: 'Avoid sequential patterns: Sequential sequences are cracked in seconds by brute-force bots.',
        severity: 'warning',
      });
    }
    if (password.length >= 14 && hasUpper && hasLower && hasNumber && hasSpecial && !(hasTested && isExposed)) {
      tips.push({
        text: 'Strong enterprise baseline: Meets NIST SP 800-63B high-assurance guidelines.',
        severity: 'good',
      });
    }
    return tips;
  }, [hasTested, isExposed, breachCount, password, hasUpper, hasLower, hasNumber, hasSpecial]);

  const computeScoreForValue = (val: string) => {
    if (!val) return { score: 0, label: 'Not Entered' };
    if (COMMON_PASSWORDS.includes(val.toLowerCase())) {
      const s = Math.min(22, val.length * 2);
      return { score: s, label: s >= 20 ? 'Weak' : 'Critical / Very Weak' };
    }
    const criteria = [
      val.length >= 8,
      /[A-Z]/.test(val),
      /[a-z]/.test(val),
      /[0-9]/.test(val),
      /[^A-Za-z0-9]/.test(val),
    ].filter(Boolean).length;
    let s = (criteria / 5) * 60;
    if (val.length >= 12) s += 20;
    if (val.length >= 16) s += 20;
    else if (val.length > 8) s += (val.length - 8) * 2.5;
    const finalScore = Math.min(100, Math.round(s));
    const label =
      finalScore >= 80
        ? 'Very Strong'
        : finalScore >= 60
        ? 'Strong'
        : finalScore >= 40
        ? 'Moderate'
        : finalScore >= 20
        ? 'Weak'
        : 'Critical / Very Weak';
    return { score: finalScore, label };
  };

  // Real k-Anonymity API call
  const runPasswordCheck = async (targetPassword: string) => {
    if (!targetPassword) return;
    setIsChecking(true);
    setCheckError(null);

    try {
      const result = await passwordService.checkPassword(targetPassword);
      setCheckResult(result);
      setHasTested(true);

      const { score, label } = computeScoreForValue(targetPassword);

      // Save privacy-safe audit record in background
      await passwordService.recordAudit({
        isPwned: result.isPwned,
        breachCount: result.breachCount,
        strengthScore: score,
        strengthLabel: label,
      });

      // Refresh history
      const latestHistory = await passwordService.getHistory();
      setHistory(latestHistory);
    } catch (err: any) {
      setCheckError(err.message || 'Failed to check password exposure.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleCheckPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPasswordCheck(password);
  };

  const generatePasswordString = (
    len: number,
    upper: boolean,
    lower: boolean,
    nums: boolean,
    syms: boolean
  ) => {
    let chars = '';
    if (upper) chars += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    if (lower) chars += 'abcdefghijkmnopqrstuvwxyz';
    if (nums) chars += '23456789';
    if (syms) chars += '!@#$%^&*()-_=+[]{}|;:,.<>?';
    if (!chars) chars = 'abcdefghijkmnopqrstuvwxyz';

    let res = '';
    const array = new Uint32Array(len);
    window.crypto.getRandomValues(array);
    for (let i = 0; i < len; i++) {
      res += chars[array[i] % chars.length];
    }
    return res;
  };

  const handleOpenGenerator = () => {
    const fresh = generatePasswordString(
      genLength,
      genIncludeUpper,
      genIncludeLower,
      genIncludeNumbers,
      genIncludeSymbols
    );
    setGenGenerated(fresh);
    setShowGeneratorModal(true);
  };

  const handleRegenerate = () => {
    const fresh = generatePasswordString(
      genLength,
      genIncludeUpper,
      genIncludeLower,
      genIncludeNumbers,
      genIncludeSymbols
    );
    setGenGenerated(fresh);
  };

  const applyGeneratedPassword = async () => {
    if (!genGenerated) return;
    setPassword(genGenerated);
    setShowPassword(true);
    setShowGeneratorModal(false);
    setCheckResult(null);
    setHasTested(false);
    await runPasswordCheck(genGenerated);
  };

  const copyPasswordToClipboard = (txt?: string) => {
    const toCopy = txt || password;
    navigator.clipboard.writeText(toCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-16 px-1 sm:px-2 text-[var(--text)] font-sans">
      {/* ─── 1. TOP HEADER SECTION ────────────────────────────────────────── */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--primary-2)] shadow-sm">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text)]">
                  Password Checker &amp; Exposure Audit
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-purple-400">
                  <ShieldCheck className="h-3 w-3" /> k-Anonymity SHA-1
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Audit credentials against known leaked passwords using client-side k-anonymity hashing.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
              Zero-Knowledge Safe
            </span>
            <button
              type="button"
              onClick={handleOpenGenerator}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-white hover:brightness-110 transition shadow-sm"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Password Generator</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 2. KPI / ENTROPY METRICS STRIP ───────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Shannon Entropy</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-indigo-400">
              <Zap className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-[var(--text)] tracking-tight">
              {entropyBits} <span className="text-xs font-medium text-[var(--muted)]">bits</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
              <Check className="h-3 w-3" />
              <span>
                {!password
                  ? 'Enter a password to calculate'
                  : entropyBits > 60
                  ? 'Exceeds NIST guidelines'
                  : 'Below 60-bit recommendation'}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Leak Occurrences</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-rose-400">
              <Database className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-[var(--text)] tracking-tight">
              {hasTested ? (isExposed ? `${breachCount.toLocaleString()} Seen` : '0 Matches') : 'Not Audited'}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <span>
                {hasTested
                  ? isExposed
                    ? 'Confirmed compromised in leaks'
                    : 'Not found in known leaked passwords'
                  : 'Check against known leaked passwords'}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Est. GPU Crack Time</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-amber-400">
              <Cpu className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-[var(--text)] tracking-tight">
              {password ? crackTimeGPU : '—'}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <span>Entropy estimate (100 GH/s)</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--muted)]">Security Verdict</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-purple-400">
              <Shield className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-[var(--text)] tracking-tight">
              {hasTested && isExposed ? 'Compromised' : strengthLabel}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <span>
                Score: {hasTested && isExposed ? Math.min(20, strengthScore) : strengthScore}/100
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 3. CHECKER INPUT FORM & HOW IT WORKS ARCHITECTURE ───────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Form Card (8 cols) */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[var(--text)]">
                  Enter Password to Audit
                </h2>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  Type or paste a password to estimate strength and check against known leaked passwords.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenGenerator}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--active-border)] transition"
                >
                  <Sparkles className="h-3 w-3 text-purple-400" />
                  <span>Generate</span>
                </button>
              </div>
            </div>

            {checkError && (
              <div className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center gap-2 text-xs text-rose-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{checkError}</span>
              </div>
            )}

            {/* Input Form */}
            <form onSubmit={handleCheckPassword} className="mt-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setCheckResult(null);
                      setHasTested(false);
                      setCheckError(null);
                    }}
                    placeholder="Enter password..."
                    className="w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 text-sm font-mono text-[var(--text)] placeholder-[var(--muted)] focus:border-[var(--active-border)] focus:outline-none focus:ring-1 focus:ring-[var(--primary)] pr-20 transition shadow-inner"
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {password && (
                      <button
                        type="button"
                        onClick={() => copyPasswordToClipboard()}
                        title="Copy to clipboard"
                        className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel)] transition"
                      >
                        {copied ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel)] transition"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isChecking || !password}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-sm hover:brightness-110 active:scale-95 disabled:opacity-60 shrink-0 transition"
                >
                  {isChecking ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-4 w-4" />
                      <span>Audit Password</span>
                    </>
                  )}
                </button>
              </div>

              {/* Progress bar under input */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--muted)]">
                  <span>Entropy &amp; Complexity Meter</span>
                  <span
                    className={`font-semibold ${
                      strengthScore >= 80
                        ? 'text-emerald-400'
                        : strengthScore >= 40
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {strengthScore}% ({strengthLabel})
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--panel-soft)] border border-[var(--line)]">
                  <div
                    className={`h-full transition-all duration-300 rounded-full ${
                      strengthScore >= 80
                        ? 'bg-gradient-to-r from-teal-500 to-emerald-400'
                        : strengthScore >= 50
                        ? 'bg-gradient-to-r from-amber-500 to-teal-400'
                        : strengthScore >= 30
                        ? 'bg-gradient-to-r from-orange-500 to-amber-400'
                        : 'bg-gradient-to-r from-rose-600 to-rose-400'
                    }`}
                    style={{ width: `${password ? Math.max(4, strengthScore) : 0}%` }}
                  />
                </div>
              </div>

              {/* Bottom privacy note */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-[var(--muted)] pt-1.5 border-t border-[var(--line)] gap-2">
                <div className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span>
                    Zero-Knowledge Privacy: We never log, cache, or transmit plaintext passwords.
                  </span>
                </div>
                <div className="font-mono text-[10px] text-[var(--muted-soft)]">
                  SHA-1 Prefix: {hashPrefix ? `${hashPrefix}*****` : 'Client-Side SHA-1'}
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Right How It Works / Security Architecture Card (4 cols) */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                Verification Architecture
              </h3>
              <span className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] font-mono text-purple-400">
                k-Anonymity
              </span>
            </div>

            <p className="text-xs text-[var(--muted)] leading-relaxed mb-4">
              Your password is hashed locally using a 160-bit SHA-1 digest. Only the first 5 characters are queried against the breach index.
            </p>

            <div className="space-y-3">
              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)]">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-500/20 bg-purple-500/10 text-purple-400 shrink-0">
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">1. Local Hash Derivation</div>
                  <div className="text-[10px] text-[var(--muted)]">Browser computes client-side hash</div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)]">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-500/20 bg-indigo-500/10 text-indigo-400 shrink-0">
                  <Globe className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">2. 5-Char Prefix Query</div>
                  <div className="text-[10px] text-[var(--muted)]">Zero leak of full hash or plaintext</div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)]">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-400 shrink-0">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[var(--text)]">3. Local Match Comparison</div>
                  <div className="text-[10px] text-[var(--muted)]">Result matches returned suffix list</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 4. AUDIT RESULTS: EXPOSURE & STRENGTH DIAGNOSTICS ─────────────── */}
      {hasTested && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Exposure Banner / Card (8 cols) */}
          <div className="lg:col-span-8">
            {isExposed ? (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 lg:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-rose-500/20 pb-3 gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 shrink-0">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-rose-300">
                        Compromised: Password Found in Known Leaks
                      </h2>
                      <p className="text-xs text-[var(--text)] opacity-90">
                        This password has appeared in known leaked passwords and should not be used on any account.
                      </p>
                    </div>
                  </div>
                  <span className="self-start sm:self-center rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white shadow-sm">
                    High Risk
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center pt-1">
                  {/* Gauge Ring */}
                  <div className="sm:col-span-5 flex flex-col items-center justify-center">
                    <div className="relative flex items-center justify-center h-36 w-36">
                      <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                        <path
                          className="text-[var(--panel-soft)]"
                          strokeWidth="3.5"
                          stroke="currentColor"
                          fill="none"
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                        <path
                          className="text-rose-500"
                          strokeDasharray={`${exposureGaugePercent}, 100`}
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          stroke="currentColor"
                          fill="none"
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-xl font-black text-[var(--text)]">
                          {breachCount.toLocaleString()}
                        </span>
                        <span className="text-[9px] font-semibold text-[var(--muted)] uppercase tracking-wider">
                          Occurrences
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 text-xs font-bold text-rose-400">
                      Matched in Pwned Passwords dataset
                    </div>
                  </div>

                  {/* Metadata Table */}
                  <div className="sm:col-span-7 space-y-2 text-xs">
                    <div className="flex items-center justify-between py-1.5 border-b border-rose-500/20">
                      <span className="text-[var(--muted)] flex items-center gap-1.5">
                        <Terminal className="h-3.5 w-3.5 text-rose-400" />
                        k-Anonymity SHA-1 Prefix
                      </span>
                      <span className="font-mono font-semibold text-[var(--text)]">{hashPrefix}*****</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-rose-500/20">
                      <span className="text-[var(--muted)] flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-rose-400" />
                        Pwned Occurrences
                      </span>
                      <span className="font-semibold text-[var(--text)]">
                        {breachCount.toLocaleString()} times
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-rose-500/20">
                      <span className="text-[var(--muted)] flex items-center gap-1.5">
                        <Database className="h-3.5 w-3.5 text-rose-400" />
                        Intelligence Feed
                      </span>
                      <span className="font-semibold text-[var(--text)]">Pwned Passwords Range API</span>
                    </div>

                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-[var(--muted)] flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-rose-400" />
                        Attack Vector Risk
                      </span>
                      <span className="font-semibold text-rose-400">Credential Stuffing Target</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 lg:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 shrink-0">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-emerald-300">
                      Clear: No Breach Exposure Detected
                    </h2>
                    <p className="text-xs text-[var(--text)] opacity-90 mt-0.5">
                      This password does not match any record among known leaked passwords.
                    </p>
                    {hashPrefix && (
                      <p className="font-mono text-[10px] text-emerald-400/80 mt-1">
                        Prefix checked: {hashPrefix}***** (0 suffix matches)
                      </p>
                    )}
                  </div>
                </div>
                <span className="self-start sm:self-center rounded-full bg-emerald-600 px-3.5 py-1 text-xs font-bold text-white shadow-sm">
                  Safe &amp; Unique
                </span>
              </div>
            )}
          </div>

          {/* Right Password Strength Gauge & Criteria Card (4 cols) */}
          <div className="lg:col-span-4 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3 border-b border-[var(--line)] pb-2.5">
                <h3 className="text-sm font-bold text-[var(--text)]">Password Strength</h3>
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badgeColor}`}
                >
                  {strengthLabel}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-1">
                {/* Radial Strength Ring */}
                <div className="relative flex items-center justify-center h-28 w-28 shrink-0">
                  <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-[var(--panel-soft)]"
                      strokeWidth="3.6"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                    <path
                      className={
                        strengthScore >= 80
                          ? 'text-emerald-400'
                          : strengthScore >= 50
                          ? 'text-amber-400'
                          : 'text-rose-500'
                      }
                      strokeDasharray={`${strengthScore}, 100`}
                      strokeWidth="3.6"
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-lg font-black text-[var(--text)]">{strengthScore}/100</span>
                    <span className="text-[10px] font-semibold text-[var(--muted)]">Score</span>
                  </div>
                </div>

                {/* Criteria Checklist */}
                <div className="flex-1 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--muted)] text-[11px]">8+ Characters</span>
                    {hasMinLength ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--muted)] text-[11px]">Uppercase (A-Z)</span>
                    {hasUpper ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--muted)] text-[11px]">Lowercase (a-z)</span>
                    {hasLower ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--muted)] text-[11px]">Number (0-9)</span>
                    {hasNumber ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[var(--muted)] text-[11px]">Symbol (!@#)</span>
                    {hasSpecial ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2.5 mt-2 border-t border-[var(--line)] text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--muted)] text-[11px]">Est. CPU Crack Time:</span>
                  <span className="font-bold text-[var(--text)]">{crackTimeDesktop}</span>
                </div>
                <div className="text-[10px] text-[var(--muted-soft)] mt-0.5">
                  {isCommonPassword
                    ? 'Common word dictionary match'
                    : hasTested && isExposed
                    ? 'Already present in leaked password lists'
                    : 'Entropy estimate (10 MH/s CPU rate)'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── 5. HONEST DATA LIMITATIONS, AUDIT HISTORY & RECOMMENDATIONS ──── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column (8 cols): Honest Info Card + Privacy-Safe Audit History */}
        <div className="lg:col-span-8 space-y-4">
          {/* Honest Info Card replacing fake breach table */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                <Info className="h-5 w-5" />
              </div>
              <div className="space-y-2.5 flex-1">
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">
                    About Breach Attribution
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
                    Pwned Passwords only tells how many times a password appeared in leaks, not which breaches. To see which breaches an email appeared in, use Email Search.
                  </p>
                </div>
                <div>
                  <Link
                    to="/search/email"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 transition"
                  >
                    <span>Go to Email Search</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Privacy-Safe Audit History */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 lg:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-[var(--line)] gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-400">
                  <History className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">
                    Recent Password Audit History
                  </h3>
                  <p className="text-xs text-[var(--muted)]">
                    Privacy-preserving audit log. Only timestamp and outcome metadata are saved—never passwords or hashes.
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400 self-start sm:self-auto">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Metadata Only</span>
              </div>
            </div>

            {history.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--muted)] space-y-1">
                <p className="font-semibold text-[var(--text)]">No audit records yet</p>
                <p>Run a password audit above while signed in to save privacy-safe check history.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[10px] uppercase font-mono tracking-wider text-[var(--muted)]">
                      <th className="pb-3 font-semibold">Checked At</th>
                      <th className="pb-3 font-semibold">Result</th>
                      <th className="pb-3 font-semibold">Occurrences</th>
                      <th className="pb-3 font-semibold text-right">Strength</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {history.map((record) => (
                      <tr key={record.id} className="hover:bg-[var(--panel-soft)]/50 transition">
                        <td className="py-3 font-mono text-[var(--text)] whitespace-nowrap">
                          {new Date(record.checkedAt).toLocaleString()}
                        </td>
                        <td className="py-3 whitespace-nowrap">
                          {record.isPwned ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              <span>EXPOSED</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>NOT FOUND</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 font-mono font-medium text-[var(--text)] whitespace-nowrap">
                          {record.breachCount > 0 ? (
                            <span className="text-rose-400 font-bold">
                              {record.breachCount.toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-emerald-400">0</span>
                          )}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text)]">
                            {record.strengthScore}/100 &bull; {record.strengthLabel}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Recommendations & Tips Column (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Card 1: Actionable Recommendations (Dynamic from improvementTips) */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] mb-3">
              Actionable Recommendations
            </h3>

            <div className="space-y-3 text-xs">
              {improvementTips.length === 0 ? (
                <div className="text-[11px] text-[var(--muted)] py-2">
                  Enter a password above to view real-time strength and exposure recommendations.
                </div>
              ) : (
                improvementTips.map((tip, idx) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border shrink-0 ${
                        tip.severity === 'critical'
                          ? 'border-rose-500/20 bg-rose-500/10 text-rose-400'
                          : tip.severity === 'warning'
                          ? 'border-amber-500/20 bg-amber-500/10 text-amber-400'
                          : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                      }`}
                    >
                      {tip.severity === 'critical' ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : tip.severity === 'warning' ? (
                        <Shield className="h-4 w-4" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-[var(--text)]">
                        {tip.severity === 'critical'
                          ? 'Exposed Credential'
                          : tip.severity === 'warning'
                          ? 'Recommendation'
                          : 'Security Verified'}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] leading-relaxed">
                        {tip.text}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenGenerator}
              className="w-full mt-4 rounded-xl border border-[var(--active-border)] bg-[var(--primary)] py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 transition flex items-center justify-center gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Launch Password Generator</span>
            </button>
          </div>

          {/* Card 2: NIST SP 800-63B Guidelines */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[var(--text)] mb-2.5">
              NIST SP 800-63B Guidelines
            </h3>

            <div className="space-y-2 text-xs text-[var(--muted)]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-[var(--text)]">Length &gt; Complexity: Minimum 14+ characters</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-[var(--text)]">Passphrases offer higher entropy than short symbols</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-[var(--text)]">Store credentials in a dedicated password vault</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span className="text-[var(--text)]">Avoid repetitive patterns and personal dates</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 6. INTERACTIVE PASSWORD GENERATOR MODAL ──────────────────────── */}
      {showGeneratorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-2xl text-[var(--text)] space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-500/25 bg-purple-500/10 text-purple-400">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text)]">Cryptographic Generator</h3>
                  <p className="text-xs text-[var(--muted)]">Generate high-entropy randomized strings</p>
                </div>
              </div>
              <button
                onClick={() => setShowGeneratorModal(false)}
                className="rounded-lg p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--panel-soft)] transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Generated String Box */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--muted)]">Generated Password</label>
              <div className="flex items-center gap-2">
                <div className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3.5 py-3 font-mono text-sm sm:text-base font-bold text-emerald-400 select-all break-all shadow-inner">
                  {genGenerated}
                </div>
                <button
                  type="button"
                  onClick={handleRegenerate}
                  title="Generate new"
                  className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[var(--text)] hover:border-[var(--active-border)] hover:bg-[var(--panel)] transition shrink-0"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => copyPasswordToClipboard(genGenerated)}
                  title="Copy password"
                  className="rounded-xl border border-[var(--active-border)] bg-[var(--primary)] p-3 text-white hover:brightness-110 transition shrink-0"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Length slider */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text)]">
                <span>Password Length</span>
                <span className="font-mono text-purple-400">{genLength} Characters</span>
              </div>
              <input
                type="range"
                min={8}
                max={48}
                value={genLength}
                onChange={(e) => {
                  const len = Number(e.target.value);
                  setGenLength(len);
                  setGenGenerated(
                    generatePasswordString(
                      len,
                      genIncludeUpper,
                      genIncludeLower,
                      genIncludeNumbers,
                      genIncludeSymbols
                    )
                  );
                }}
                className="w-full accent-purple-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>8</span>
                <span>16</span>
                <span>24</span>
                <span>32</span>
                <span>48</span>
              </div>
            </div>

            {/* Options Checkboxes */}
            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] cursor-pointer hover:border-[var(--active-border)] transition">
                <input
                  type="checkbox"
                  checked={genIncludeUpper}
                  onChange={(e) => {
                    setGenIncludeUpper(e.target.checked);
                    setGenGenerated(
                      generatePasswordString(
                        genLength,
                        e.target.checked,
                        genIncludeLower,
                        genIncludeNumbers,
                        genIncludeSymbols
                      )
                    );
                  }}
                  className="rounded border-[var(--line)] text-purple-600 focus:ring-purple-500"
                />
                <span className="text-[var(--text)] font-medium">Uppercase (A-Z)</span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] cursor-pointer hover:border-[var(--active-border)] transition">
                <input
                  type="checkbox"
                  checked={genIncludeLower}
                  onChange={(e) => {
                    setGenIncludeLower(e.target.checked);
                    setGenGenerated(
                      generatePasswordString(
                        genLength,
                        genIncludeUpper,
                        e.target.checked,
                        genIncludeNumbers,
                        genIncludeSymbols
                      )
                    );
                  }}
                  className="rounded border-[var(--line)] text-purple-600 focus:ring-purple-500"
                />
                <span className="text-[var(--text)] font-medium">Lowercase (a-z)</span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] cursor-pointer hover:border-[var(--active-border)] transition">
                <input
                  type="checkbox"
                  checked={genIncludeNumbers}
                  onChange={(e) => {
                    setGenIncludeNumbers(e.target.checked);
                    setGenGenerated(
                      generatePasswordString(
                        genLength,
                        genIncludeUpper,
                        genIncludeLower,
                        e.target.checked,
                        genIncludeSymbols
                      )
                    );
                  }}
                  className="rounded border-[var(--line)] text-purple-600 focus:ring-purple-500"
                />
                <span className="text-[var(--text)] font-medium">Numbers (0-9)</span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] cursor-pointer hover:border-[var(--active-border)] transition">
                <input
                  type="checkbox"
                  checked={genIncludeSymbols}
                  onChange={(e) => {
                    setGenIncludeSymbols(e.target.checked);
                    setGenGenerated(
                      generatePasswordString(
                        genLength,
                        genIncludeUpper,
                        genIncludeLower,
                        genIncludeNumbers,
                        e.target.checked
                      )
                    );
                  }}
                  className="rounded border-[var(--line)] text-purple-600 focus:ring-purple-500"
                />
                <span className="text-[var(--text)] font-medium">Symbols (!@#$)</span>
              </label>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setShowGeneratorModal(false)}
                className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--active-border)] transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={applyGeneratedPassword}
                className="rounded-xl border border-[var(--active-border)] bg-[var(--primary)] px-5 py-2 text-xs font-bold text-white shadow-sm hover:brightness-110 transition"
              >
                Use &amp; Test This Password
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
