export type BreachSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type ExposedDataType =
  | 'mail'
  | 'lock'
  | 'user'
  | 'phone'
  | 'location'
  | 'id'
  | 'database'
  | 'financial'
  | 'ip';

export interface BreachRecord {
  id: string;
  name: string;
  title: string | null;
  domain: string | null;
  breachDate: string | null;
  addedDate: string | null;
  modifiedDate?: string | null;
  pwnCount: number | null;
  description: string | null;
  dataClasses: string[];
  severity: BreachSeverity;
  industry?: string | null;
  isVerified: boolean;
  isFabricated: boolean;
  isSensitive: boolean;
  isRetired: boolean;
  isSpamList: boolean;
  passwordRisk?: string | null;
  reference?: string | null;
  sampleExposedFields?: string[];
}

export interface PasteRecord {
  id: string;
  title: string;
  date: string;
  source: string;
  emailCount?: number;
  url?: string;
}

export interface EmailLookupResult {
  found: boolean;
  email: string;
  breachCount: number;
  breaches: BreachRecord[];
  rawBreachNames?: string[];
  pastes?: PasteRecord[];
  summary?: {
    highRiskBreaches: number;
    exposedDataClasses: string[];
    earliestBreach?: string;
    latestBreach?: string;
  };
}

export interface DomainLookupResult {
  found: boolean;
  domain: string;
  breachCount: number;
  breaches: BreachRecord[];
  supported?: boolean;
  error?: string;
  subdomains?: string[];
  employeeCountExposed?: number;
  topDataClasses?: string[];
  status?:
    | 'verified_available'
    | 'needs_api_key'
    | 'unverified'
    | 'not_available_for_domain'
    | 'rate_limited'
    | 'error'
    | 'api_unauthorized';
  message?: string;
  accounts?: Array<{
    maskedEmail: string;
    breachName: string;
    domain?: string;
    breachedDate?: string;
    xposedData?: string[];
    passwordRisk?: boolean;
    details?: string;
  }>;
}

export interface BreachSearchParams {
  query?: string;
  domain?: string;
  dataClass?: string;
  severity?: BreachSeverity;
  page?: number;
  limit?: number;
  sortBy?: 'date' | 'pwnCount' | 'name';
  sortOrder?: 'asc' | 'desc';
}

export interface BreachSearchResult {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  breaches: BreachRecord[];
}

export interface PasswordRangeResult {
  hashPrefix: string;
  totalMatches: number;
  isPwned: boolean;
  suffixes: Array<{ suffix: string; count: number }>;
}
