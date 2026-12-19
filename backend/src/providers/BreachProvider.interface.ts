import {
  EmailLookupResult,
  DomainLookupResult,
  BreachSearchParams,
  BreachSearchResult,
  PasswordRangeResult,
} from './types';

/**
 * Standard abstraction contract for breach intelligence data providers.
 * All third-party providers (e.g. HIBP, DeHashed, IntelX) or local mock providers
 * must implement this contract.
 */
export interface BreachProvider {
  /**
   * Identifying name of the data provider implementation (e.g. "NotConfigured", "LocalDev", "HIBP").
   */
  readonly name: string;

  /**
   * Indicates whether the provider has valid API credentials and active connectivity.
   */
  readonly isConfigured: boolean;

  /**
   * Queries breach dumps and paste records associated with a targeted email address.
   */
  lookupEmail(email: string): Promise<EmailLookupResult>;

  /**
   * Analyzes an organizational domain for exposed credentials, subdomains, and incident records.
   */
  lookupDomain(domain: string): Promise<DomainLookupResult>;

  /**
   * Queries breach catalog events directly attributing compromise to the specified domain.
   */
  lookupDomainBreaches?(domain: string): Promise<import('./types').BreachRecord[]>;

  /**
   * Searches and filters the global catalog of historic and newly indexed data breaches.
   */
  searchBreaches(params: BreachSearchParams): Promise<BreachSearchResult>;

  /**
   * Performs k-Anonymity SHA-1 hash prefix range query (returns suffix matches without revealing password).
   */
  lookupPasswordRange(prefix: string): Promise<PasswordRangeResult>;
}
