export type UserRole = 'user' | 'admin' | 'super_admin';
export type UserStatus = 'active' | 'suspended' | 'pending';
export type SignupPersona = 'security_professional' | 'business_owner' | 'other';

export type OrgMemberRole = 'owner' | 'admin' | 'member' | 'analyst';
export type OrgMemberStatus = 'active' | 'invited';

export type BillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'canceled' | 'past_due' | 'trialing';

export interface IUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  signupPersona?: SignupPersona;
  status: UserStatus;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IOrganization {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface IWorkspace {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface IOrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  role: OrgMemberRole;
  status: OrgMemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ISubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  domainLimit: number;
  seatLimit: number;
  scanLimit: number;
  searchLimit: number;
  monitoringLimit: number;
  apiLimit: number;
  reportLimit: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ISubscription {
  id: string;
  organizationId: string;
  planId: string | ISubscriptionPlan;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  provider: string;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
  meta?: Record<string, any>;
}

export interface AuthUserResponse {
  user: IUser;
  organization: IOrganization;
  workspace: IWorkspace;
  subscription: ISubscription | null;
}

export interface PasswordRangeSuffix {
  suffix: string;
  count: number;
}

export interface PasswordRangeResponse {
  prefix: string;
  suffixes: PasswordRangeSuffix[];
}

export interface PasswordAuditRecord {
  id: string;
  checkedAt: string;
  isPwned: boolean;
  breachCount: number;
  strengthScore?: number;
  strengthLabel?: string;
}

export type BreachSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type BreachCatalogSource = 'xposedornot' | 'haveibeenpwned';

export interface BreachSourceRecord {
  source: BreachCatalogSource;
  sourceName: string;
  title?: string | null;
  domain?: string | null;
  breachedDate?: string | null;
  addedDate?: string | null;
  modifiedDate?: string | null;
  recordsCount?: number | null;
  description?: string | null;
  dataClasses?: string[];
  industry?: string | null;
  passwordRisk?: string | null;
  reference?: string | null;
  isVerified?: boolean;
  isFabricated?: boolean;
  isSensitive?: boolean;
  isRetired?: boolean;
  isSpamList?: boolean;
  firstSeenAt: string;
  lastSyncedAt: string;
}

export interface BreachSourceAttribution {
  source: BreachCatalogSource;
  label: string;
  url: string;
  license?: string;
}

export interface BreachItem {
  id: string;
  mergeKey?: string;
  name: string;
  title?: string | null;
  domain: string | null;
  breachedDate: string | null;
  addedDate?: string | null;
  modifiedDate?: string | null;
  recordsCount: number | null;
  description: string | null;
  dataClasses: string[];
  industry?: string | null;
  passwordRisk?: string | null;
  reference?: string | null;
  severity: BreachSeverity;
  isVerified: boolean;
  isFabricated?: boolean;
  isSensitive?: boolean;
  isSpamList?: boolean;
  sources?: BreachSourceRecord[];
  attributions?: BreachSourceAttribution[];
}

export interface EmailSearchResponse {
  email: string;
  maskedEmail: string;
  breachCount: number;
  totalRecords: number;
  severityScore: number;
  severityLabel: BreachSeverity;
  exposedDataClasses: string[];
  breaches: BreachItem[];
  searchedAt: string;
  requiresVerification?: boolean;
  bypassedVerification?: boolean;
  message?: string;
}

export interface SearchHistoryItem {
  id: string;
  maskedEmail: string;
  breachCount: number;
  breachNames: string[];
  severity: BreachSeverity;
  searchedAt: string;
}

export interface BreachCatalogResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalRecordsSum: number;
  breaches: BreachItem[];
  lastSyncedAt?: string | null;
}

export interface BreachStats {
  totalBreaches: number;
  totalRecords: number;
  totalDataClasses: number;
  topDataClasses: Array<{ label: string; count: number; percentage: string }>;
  topIndustries: Array<{ label: string; count: number }>;
  breachesByYear: Array<{ year: string; count: number; recordsCount: number }>;
  sourceCounts: {
    xposedornot: number;
    haveibeenpwned: number;
    merged: number;
  };
  excludedCounts?: {
    fabricated: number;
    spamList: number;
  };
  includeNoise?: boolean;
  lastSyncedAt: string | null;
}

export interface CatalogSourceSyncState {
  source: BreachCatalogSource;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  status: 'never_synced' | 'not_configured' | 'syncing' | 'succeeded' | 'partial' | 'failed';
  lastError: string | null;
  fetchedCount: number;
  ingestedCount: number;
  retiredExcludedCount?: number;
}

export interface CatalogSyncStatusDto {
  status: 'idle' | 'syncing' | 'partial' | 'succeeded' | 'failed';
  lastSyncAt: string | null;
  lastSuccessAt: string | null;
  totalCatalogCount: number;
  sources: {
    xposedornot: CatalogSourceSyncState;
    haveibeenpwned: CatalogSourceSyncState;
  };
}

export interface BreachQueryFilter {
  search?: string;
  source?: BreachCatalogSource | 'All';
  industry?: string;
  dataClass?: string;
  year?: string;
  yearFrom?: string;
  yearTo?: string;
  minRecords?: number;
  maxRecords?: number;
  verified?: 'all' | 'verified' | 'unverified';
  sensitive?: 'all' | 'sensitive' | 'standard';
  includeFabricated?: boolean;
  includeSpamList?: boolean;
  severity?: string;
  sortBy?: 'date' | 'records' | 'name';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// Watchlist Types
export type WatchlistType = 'email' | 'domain' | 'keyword' | 'ip';
export type WatchlistStatus = 'active' | 'paused' | 'unverified' | 'verified';
export type WatchlistRiskLevel = 'High' | 'Medium' | 'Low' | 'No Risk';
export type ScanState = 'never_scanned' | 'clean' | 'exposed' | 'scan_failed' | 'not_supported';

export interface WatchlistItemDto {
  id: string;
  type: WatchlistType;
  value: string;
  status: WatchlistStatus;
  riskLevel: WatchlistRiskLevel;
  scanState: ScanState;
  scanError?: string;
  lastCheckedAt: string | null;
  lastResultCount: number;
  notes?: string;
  requiresVerification?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WatchlistStats {
  total: number;
  active: number;
  paused: number;
  unverified: number;
  compromised: number;
  maxLimit: number;
  usagePercentage: number;
  typeCounts: Record<WatchlistType, number>;
  riskCounts: Record<WatchlistRiskLevel, number>;
}

export interface WatchlistQueryFilter {
  page?: number;
  limit?: number;
  search?: string;
  type?: WatchlistType | 'all';
  status?: WatchlistStatus | 'all' | 'compromised';
  riskLevel?: WatchlistRiskLevel | 'all';
  sortBy?: 'createdAt' | 'lastCheckedAt' | 'value' | 'lastResultCount';
  sortOrder?: 'asc' | 'desc';
}

export interface WatchlistListResponse {
  items: WatchlistItemDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: WatchlistStats;
}

export interface CreateWatchlistItemInput {
  type: WatchlistType;
  value: string;
  notes?: string;
  otp?: string;
  bypassVerification?: boolean;
}

export interface BulkCreateWatchlistInput {
  items: Array<{
    type: WatchlistType;
    value: string;
    notes?: string;
  }>;
}

export interface BulkCreateWatchlistResult {
  createdCount: number;
  skippedCount: number;
  errors: Array<{ value: string; reason: string }>;
  items: WatchlistItemDto[];
}

// ==========================================
// Monitoring & Alerts Types (Step 6)
// ==========================================

export type ScanTrigger = 'scheduled' | 'manual';
export type ScanStatus = 'pending' | 'running' | 'completed' | 'failed' | 'partial';

export interface ScanDto {
  id: string;
  owner: string;
  trigger: ScanTrigger;
  status: ScanStatus;
  startedAt: string;
  finishedAt?: string | null;
  itemsScanned: number;
  newFindings: number;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonitoringOverviewDto {
  totalTargets: number;
  activeTargets: number;
  clean: number;
  exposed: number;
  scanFailed: number;
  notSupported: number;
  neverScanned: number;
  lastScanAt: string | null;
  activeScans: number;
  queueStatus: 'online' | 'unavailable';
  cooldownRemainingSeconds?: number;
}

export type AlertSeverityLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type AlertStatusState = 'new' | 'read' | 'resolved';

export interface AlertBreachDetails {
  recordsCount?: number;
  dataClasses?: string[];
  date?: string;
  description?: string;
  industry?: string;
  logoUrl?: string;
  isVerified?: boolean;
}

export interface AlertDto {
  id: string;
  owner: string;
  watchlistItem: {
    id: string;
    type: WatchlistType;
    value: string;
    maskedValue?: string;
  };
  breachName: string;
  breachDetails: AlertBreachDetails;
  severity: AlertSeverityLevel;
  status: AlertStatusState;
  isBaseline?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AlertsQueryFilter {
  status?: AlertStatusState | 'all';
  severity?: AlertSeverityLevel | 'all';
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'severity' | 'breachName';
  sortOrder?: 'asc' | 'desc';
}

export interface AlertsListResponse {
  alerts: AlertDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  unreadCount: number;
}

export interface ScansQueryFilter {
  status?: ScanStatus | 'all';
  trigger?: ScanTrigger | 'all';
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'startedAt';
  sortOrder?: 'asc' | 'desc';
}

export interface ScansListResponse {
  scans: ScanDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface UnreadAlertsCountResponse {
  count: number;
}

export interface ManualScanResponse {
  success: boolean;
  message: string;
  scan?: ScanDto;
  status?: 'queued' | 'queue_unavailable' | 'running' | 'completed';
  cooldownSeconds?: number;
}

// ==========================================
// Domain & DNS Posture Types (Step 4)
// ==========================================

export type DomainStatus = 'unverified' | 'verified';
export type DomainVerificationMethod = 'dns_txt';

export type DomainVerificationFailureType =
  | 'record_not_found'
  | 'wrong_value'
  | 'dns_timeout'
  | 'dns_error';

export interface DomainDto {
  id: string;
  domain: string;
  owner: string;
  status: DomainStatus;
  method: DomainVerificationMethod;
  verificationToken: string;
  txtRecordName: string;
  txtRecordValue: string;
  verifiedAt: string | null;
  lastCheckedAt: string | null;
  recheckDueAt?: string | null;
  lastVerificationReason?: string | null;
  lastVerificationFailureType?: DomainVerificationFailureType | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDomainInput {
  domain: string;
}

export interface DomainListResponse {
  domains: DomainDto[];
  total: number;
  maxLimit: number;
  verifiedCount: number;
  unverifiedCount: number;
}

export interface VerifyDomainResponse {
  success: boolean;
  status: DomainStatus;
  message: string;
  failureType?: DomainVerificationFailureType | null;
  domain?: DomainDto;
}

export interface DnsPostureItem {
  present: boolean;
  record?: string;
  records?: string[];
  strength?: string;
  policy?: string;
  details: string;
}

export interface DnsMxServer {
  priority: number;
  exchange: string;
}

export interface DnsSpfLookupMechanism {
  domain: string;
  mechanism: string;
  lookups: number;
}

export interface DnsSpfAnalysis extends DnsPostureItem {
  status?: 'valid' | 'warning' | 'error' | 'missing' | 'lookup_failed';
  lookupFailed?: boolean;
  recordsFoundCount?: number;
  multipleRecords?: boolean;
  policyMechanism?: '-all' | '~all' | '?all' | '+all' | 'redirect' | 'none';
  policyExplanation?: string;
  lookupCount?: number;
  exceedsLookupLimit?: boolean;
  loopDetected?: boolean;
  maxDepthReached?: boolean;
  lookupMechanisms?: DnsSpfLookupMechanism[];
}

export interface DmarcTagExplanation {
  tag: string;
  value: string;
  label: string;
  explanation: string;
  status: 'good' | 'warning' | 'neutral' | 'missing';
}

export interface DnsDmarcAnalysis extends DnsPostureItem {
  status?: 'enforcing' | 'monitoring' | 'error' | 'missing' | 'lookup_failed';
  lookupFailed?: boolean;
  multipleRecords?: boolean;
  subdomainPolicy?: string;
  pct?: number;
  rua?: string[];
  ruf?: string[];
  adkim?: string;
  aspf?: string;
  parsedTags?: DmarcTagExplanation[];
}

export interface DnsDkimSelectorMatch {
  selector: string;
  record: string;
  revoked?: boolean;
}

export interface DnsDkimAnalysis {
  status: 'found' | 'none_found' | 'lookup_failed';
  checkedSelectors: string[];
  foundSelectors: DnsDkimSelectorMatch[];
  note: string;
  details: string;
}

export interface EmailSecurityGradeFactor {
  category: 'MX' | 'SPF' | 'DMARC' | 'DKIM';
  label: string;
  impact: number;
  status: 'positive' | 'warning' | 'negative' | 'neutral';
  detail: string;
}

export type EmailSecurityGrade = 'A' | 'B' | 'C' | 'D' | 'F' | 'Could not be determined';

export interface EmailSecurityGradeResult {
  grade: EmailSecurityGrade;
  score: number | null;
  maxScore: number;
  summary: string;
  undeterminedReason?: string;
  factors: EmailSecurityGradeFactor[];
}

export interface DomainDnsPosture {
  mx: DnsPostureItem & {
    records: string[];
    servers?: DnsMxServer[];
    status?: 'configured' | 'missing' | 'lookup_failed';
    lookupFailed?: boolean;
  };
  spf: DnsSpfAnalysis;
  dmarc: DnsDmarcAnalysis;
  dkim?: DnsDkimAnalysis;
  securityGrade?: EmailSecurityGradeResult;
  lastCheckedAt?: string;
  cached?: boolean;
  disclaimer: string;
  source: string;
}

export type ExposedAccountStatus =
  | 'verified_available'
  | 'needs_api_key'
  | 'unverified'
  | 'not_available_for_domain'
  | 'rate_limited'
  | 'error'
  | 'demo_data';

export interface ExposedAccountDto {
  maskedEmail: string;
  breachName: string;
  domain?: string;
  breachedDate?: string;
  xposedData?: string[];
  passwordRisk?: boolean;
  details?: string;
  isDemoData?: boolean;
}

export interface DomainExposedAccountsResult {
  status: ExposedAccountStatus;
  message: string;
  accounts: ExposedAccountDto[];
  totalExposed?: number;
  uniqueBreachCount?: number;
  dataCategories?: string[];
  scannedAt?: string;
  source: string;
  isDemoData?: boolean;
  disclosure?: string;
}

export type DomainCatalogSearchStatus =
  | 'matches_found'
  | 'no_matches_in_catalog'
  | 'catalog_empty_not_synced'
  | 'error';

export interface DomainSearchResult {
  domain: string;
  searchedAt: string;
  isVerifiedDomain: boolean;
  bypassActive?: boolean;
  catalogBreaches: {
    items: BreachItem[];
    total: number;
    source: string;
    lastSyncedAt?: string | null;
    totalRecordsChecked?: number;
    searchStatus?: DomainCatalogSearchStatus;
    note?: string;
  };
  dnsPosture: DomainDnsPosture;
  exposedAccounts: DomainExposedAccountsResult;
}

export interface DomainBypassStatusResponse {
  bypassActive: boolean;
  environment: string;
  allowedFeatures: string[];
  notice: string;
}

export interface DomainSearchHistoryItem {
  id: string;
  domain: string;
  searchedAt: string;
  catalogBreachesCount: number;
  isVerifiedDomain: boolean;
  hasDmarc: boolean;
  hasSpf: boolean;
}

export interface DomainSearchHistoryResponse {
  history: DomainSearchHistoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ==========================================
// Leak & Exposure Intelligence Types (Step 12)
// ==========================================

export interface ExposureIntelRecentAlert {
  id: string;
  maskedTarget: string;
  breachName: string;
  detectedAt: string;
  severity: string;
  isBaseline: boolean;
  dataClasses: string[];
}

export interface ExposureIntelSummaryResponse {
  userExposures: {
    hasData: boolean;
    riskScore: number | null;
    riskLabel: string;
    totalAlerts: number;
    newAlertsCount: number;
    baselineAlertsCount: number;
    resolvedAlertsCount: number;
    watchedItemsCount: number;
    scannedItemsCount: number;
    topExposedDataClasses: Array<{ name: string; count: number }>;
    recentAlerts: ExposureIntelRecentAlert[];
  };
  catalogStats: {
    totalBreaches: number;
    totalRecords: number;
    topIndustries: Array<{ industry: string; count: number }>;
    topDataClasses: Array<{ dataClass: string; count: number }>;
    breachesByYear: Array<{ year: string; count: number }>;
  };
  darkWebStatus: {
    status: 'provider_not_configured' | 'active' | 'maintenance';
    message: string;
    notice: string;
  };
}

export interface LatestBreachFeedItem {
  id: string;
  title: string;
  date: string;
  summary: string;
  url?: string;
  source: string;
}

export interface ExposureIntelFeedResponse {
  feed: LatestBreachFeedItem[];
  total: number;
  source: string;
  cachedAt: string;
}

export interface DarkWebMention {
  id: string;
  source: string;
  title: string;
  date: string;
  summary: string;
  severity?: string;
  matchedQuery: string;
}

export interface DarkWebMentionsResult {
  status: 'provider_not_configured' | 'available' | 'error' | 'rate_limited';
  supported: boolean;
  mentions: DarkWebMention[];
  total: number;
  message: string;
  providerName?: string;
}

// ==========================================
// Reports Types (Step 8)
// ==========================================

export type ReportType = 'exposure_summary' | 'watchlist_status' | 'alert_history';
export type ReportFormat = 'pdf' | 'csv';
export type ReportStatus = 'queued' | 'running' | 'done' | 'failed';

export interface ReportDateRange {
  from?: string | null;
  to?: string | null;
}

export interface ReportDto {
  id: string;
  owner: string;
  type: ReportType;
  format: ReportFormat;
  status: ReportStatus;
  fileName?: string;
  fileRef?: string | null;
  sizeBytes?: number | null;
  dateRange?: ReportDateRange;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  downloadUrl?: string;
}

export interface CreateReportInput {
  type: ReportType;
  format: ReportFormat;
  from?: string | null;
  to?: string | null;
  dateRange?: ReportDateRange;
}

export interface ReportListResponse {
  reports: ReportDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  reportsUsedThisMonth: number;
  reportsLimit: number;
  queueAvailable: boolean;
}


export interface DarkWebCoverageResult {
  status: 'provider_not_configured' | 'active' | 'maintenance';
  supported: boolean;
  providerName: string;
  sourcesMonitored: string[];
  message: string;
}

// ==========================================
// Integrations & Webhook Delivery Types (Step 10)
// ==========================================

export type IntegrationType = 'email' | 'webhook' | 'slack';
export type IntegrationStatus = 'active' | 'failing' | 'disabled';
export type DeliveryStatus = 'queued' | 'sent' | 'failed';
export type IntegrationEventType = 'scan.summary' | 'integration.test';

export interface IntegrationConfigHint {
  maskedUrl?: string;
  hasSecret?: boolean;
  maskedSecret?: string;
  maskedEmail?: string;
}

export interface IntegrationDto {
  id: string;
  owner: string;
  type: IntegrationType;
  name: string;
  configHint: IntegrationConfigHint;
  enabled: boolean;
  status: IntegrationStatus;
  lastDeliveryAt: string | null;
  consecutiveFailures: number;
  failureNotifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIntegrationInput {
  type: IntegrationType;
  name: string;
  webhookUrl?: string;
  secret?: string;
  enabled?: boolean;
}

export interface UpdateIntegrationInput {
  name?: string;
  webhookUrl?: string;
  secret?: string;
  enabled?: boolean;
}

export interface IntegrationListResponse {
  integrations: IntegrationDto[];
  total: number;
  maxLimit: number;
  queueAvailable: boolean;
}

export interface DeliveryLogDto {
  id: string;
  owner: string;
  integration: string;
  alertScanRef: string | null;
  eventType: IntegrationEventType;
  isTest: boolean;
  status: DeliveryStatus;
  httpStatus: number | null;
  error: string | null;
  attempt: number;
  maxAttempts: number;
  createdAt: string;
}

export interface DeliveryLogListResponse {
  deliveries: DeliveryLogDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TestIntegrationResponse {
  success: boolean;
  status: DeliveryStatus;
  message: string;
  httpStatus?: number | null;
  deliveryId?: string;
  queueAvailable: boolean;
}

export interface WebhookEventPayload {
  id: string;
  type: IntegrationEventType;
  timestamp: string;
  data: {
    scanId?: string;
    trigger?: 'manual' | 'scheduled' | 'test';
    isBaselineRun?: boolean;
    itemsScanned?: number;
    findingsCount: number;
    affectedTargets: string[];
    breaches: string[];
    alertsUrl: string;
    isTest: boolean;
  };
}

export * from './dashboard';

// ==========================================
// API Keys & Public API Metering Types (Step 9)
// ==========================================

export type ApiKeyScope =
  | 'breaches:read'
  | 'email:search'
  | 'domain:lookup'
  | 'passwords:check';

export type ApiKeyStatus = 'active' | 'revoked' | 'expired';

export interface ApiKeyDto {
  id: string;
  owner: string;
  name: string;
  prefix: string;
  maskedKey: string;
  scopes: ApiKeyScope[];
  status: ApiKeyStatus;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  requestsToday: number;
  requests30d: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateApiKeyInput {
  name: string;
  scopes: ApiKeyScope[];
  expiresInDays?: number | null;
}

export interface CreateApiKeyResponse {
  apiKey: ApiKeyDto;
  plainTextKey: string;
}

export interface ApiKeyDailyUsagePoint {
  date: string;
  requestsCount: number;
  successCount: number;
  errorCount: number;
  rateLimitedCount: number;
}

export interface ApiKeyListResponse {
  keys: ApiKeyDto[];
  total: number;
  activeCount: number;
  limits: {
    maxKeys: number;
    dailyLimit: number;
    rpmLimit: number;
    planSlug: string;
  };
}

export interface ApiKeyUsageResponse {
  days: number;
  totalRequests: number;
  todayRequests: number;
  successRequests: number;
  errorRequests: number;
  rateLimitedRequests: number;
  limits: {
    dailyLimit: number;
    rpmLimit: number;
    planSlug: string;
  };
  timeline: ApiKeyDailyUsagePoint[];
  perKey: Array<{
    keyId: string;
    name: string;
    prefix: string;
    status: ApiKeyStatus;
    todayRequests: number;
    totalRequests: number;
    lastUsedAt: string | null;
  }>;
}

// ─── Step 11: Settings, Team, Entitlements & Billing ──────────────────────────

export interface NotificationPreferencesDto {
  securityAdvisories: boolean;
  weeklyDigest: boolean;
  productUpdates: boolean;
  breachAlerts: boolean;
  scanCompleted: boolean;
  billingAlerts: boolean;
}

export interface PrivacyPreferencesDto {
  shareUsageTelemetry: boolean;
  threatModelImprovements: boolean;
  personalizedAdvisories: boolean;
  emailHistoryRetentionDays: number;
  domainHistoryRetentionDays: number;
  reportRetentionDays: number;
  activityRetentionDays: number;
}

export interface UserSessionDto {
  id: string;
  ipAddress: string;
  userAgent: string;
  browser: string;
  os: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface SettingsOverviewDto {
  user: IUser;
  notificationsEnabled: boolean;
  notificationPreferences: NotificationPreferencesDto;
  privacyPreferences: PrivacyPreferencesDto;
  sessions: UserSessionDto[];
}

export interface EffectivePlanLimitsDto {
  searches: number;
  watchlistSize: number;
  domains: number;
  reports: number;
  apiKeys: number;
  apiDailyLimit: number;
  apiRpmLimit: number;
  integrations: number;
  teamSeats: number;
  scans: number;
}

export interface EntitlementsSummaryDto {
  organizationId: string | null;
  planId: string | null;
  planName: string;
  planSlug: string;
  subscriptionStatus: SubscriptionStatus;
  billingCycle: BillingCycle;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  limits: EffectivePlanLimitsDto;
  usage: {
    searchesThisMonth: number;
    watchlistCount: number;
    domainsCount: number;
    reportsThisMonth: number;
    apiKeysActive: number;
    apiRequestsToday: number;
    integrationsCount: number;
    teamSeatsUsed: number;
    scansThisMonth: number;
  };
}

export interface TeamMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: OrgMemberRole;
  status: OrgMemberStatus;
  joinedAt: string;
  isCurrentUser: boolean;
}

export type TeamInvitationStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export interface TeamInvitationDto {
  id: string;
  email: string;
  role: OrgMemberRole;
  status: TeamInvitationStatus;
  expiresAt: string;
  createdAt: string;
  invitedByEmail?: string;
}

export interface TeamOverviewDto {
  organization: IOrganization;
  currentUserRole: OrgMemberRole;
  seatLimit: number;
  activeSeatCount: number;
  pendingInviteCount: number;
  members: TeamMemberDto[];
  invitations: TeamInvitationDto[];
}

export type BillingInvoiceStatus = 'paid' | 'open' | 'void' | 'failed';

export interface BillingInvoiceDto {
  id: string;
  invoiceNumber: string;
  planSlug: string;
  planName: string;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
  status: BillingInvoiceStatus;
  provider: string;
  providerInvoiceId?: string;
  description?: string;
  periodStart: string;
  periodEnd: string;
  paidAt: string | null;
  createdAt: string;
}

export interface BillingSummaryDto {
  entitlements: EntitlementsSummaryDto;
  gateway: {
    provider: 'stripe';
    mode: 'live' | 'test';
    configured: boolean;
    webhookSignatureHeader: 'stripe-signature';
  };
  invoices: BillingInvoiceDto[];
}

export interface BillingCheckoutSessionResponse {
  sessionId: string;
  provider: 'stripe';
  mode: 'live' | 'test';
  checkoutUrl: string | null;
  planSlug: string;
  billingCycle: BillingCycle;
  amountCents: number;
  currency: string;
}

// ─── Step 12: Threat-Intel Findings & OSINT Lookup ──────────────────────────

export type IntelFindingCategory = 'dark_web' | 'paste' | 'osint' | 'brand_keyword';
export type IntelFindingType =
  | 'paste_mention'
  | 'brand_mention'
  | 'lookalike_cert'
  | 'breach_catalog_match'
  | 'infra_exposure'
  | 'keyword_match';
export type IntelFindingStatus = 'new' | 'reviewing' | 'resolved' | 'false_positive';

export interface IntelFindingDto {
  id: string;
  owner: string;
  watchlistItemId: string | null;
  matchedWatchTargetMasked: string;
  matchedQuery: string;
  source: string;
  sourceLabel: string;
  category: IntelFindingCategory;
  type: IntelFindingType;
  title: string;
  severity: AlertSeverityLevel;
  snippet: string;
  redactedFields: string[];
  referenceUrl?: string;
  status: IntelFindingStatus;
  alertId: string | null;
  detectedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntelFindingsListResponse {
  findings: IntelFindingDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: {
    new: number;
    reviewing: number;
    resolved: number;
    falsePositive: number;
  };
  provider: DarkWebCoverageResult;
}

export interface IntelScanResultDto {
  scannedTargets: number;
  findingsCreated: number;
  alertsCreated: number;
  providerName: string;
  findings: IntelFindingDto[];
}

export interface OsintLookupInput {
  target: string;
  targetType: 'domain' | 'ip' | 'keyword' | 'email';
}

export interface OsintLookupResponse {
  target: string;
  maskedTarget: string;
  targetType: 'domain' | 'ip' | 'keyword' | 'email';
  queriedAt: string;
  providerStatus: DarkWebCoverageResult;
  dns: {
    aRecords: string[];
    aaaaRecords: string[];
    mxRecords: Array<{ exchange: string; priority: number }>;
    nsRecords: string[];
    hasSpf: boolean;
    hasDmarc: boolean;
  } | null;
  rdap: {
    registrar?: string;
    organization?: string;
    country?: string;
    cidr?: string;
    name?: string;
    events?: Array<{ action: string; date: string }>;
  } | null;
  certificates: Array<{
    commonName: string;
    issuerName: string;
    notBefore: string;
    notAfter: string;
  }>;
  catalogMatches: Array<{
    id: string;
    name: string;
    domain: string | null;
    breachedDate: string | null;
    recordsCount: number | null;
    severity: BreachSeverity;
    dataClasses: string[];
  }>;
  mentions: DarkWebMention[];
  warnings: string[];
}




