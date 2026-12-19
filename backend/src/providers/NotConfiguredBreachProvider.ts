import { BreachProvider } from './BreachProvider.interface';
import {
  EmailLookupResult,
  DomainLookupResult,
  BreachSearchParams,
  BreachSearchResult,
  PasswordRangeResult,
} from './types';
import { logger } from '../utils/logger';

/**
 * Default fallback provider when no third-party breach intelligence API credentials
 * (such as HIBP or DeHashed) are configured in the environment.
 * Ensures the platform continues to run stably with zero crashes.
 */
export class NotConfiguredBreachProvider implements BreachProvider {
  readonly name = 'NotConfigured';
  readonly isConfigured = false;

  constructor() {
    logger.debug('[BreachProvider] Using NotConfiguredBreachProvider default.');
  }

  async lookupEmail(email: string): Promise<EmailLookupResult> {
    const sanitizedEmail = (email || '').trim().toLowerCase();
    return {
      found: false,
      email: sanitizedEmail,
      breachCount: 0,
      breaches: [],
      pastes: [],
      summary: {
        highRiskBreaches: 0,
        exposedDataClasses: [],
      },
    };
  }

  async lookupDomain(domain: string): Promise<DomainLookupResult> {
    const sanitizedDomain = (domain || '').trim().toLowerCase();
    return {
      found: false,
      domain: sanitizedDomain,
      breachCount: 0,
      breaches: [],
      subdomains: [],
      employeeCountExposed: 0,
      topDataClasses: [],
    };
  }

  async lookupDomainBreaches(_domain: string): Promise<import('./types').BreachRecord[]> {
    return [];
  }

  async searchBreaches(params: BreachSearchParams): Promise<BreachSearchResult> {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 20));

    return {
      total: 0,
      page,
      limit,
      totalPages: 0,
      breaches: [],
    };
  }

  async lookupPasswordRange(prefix: string): Promise<PasswordRangeResult> {
    const cleanPrefix = (prefix || '').trim().toUpperCase();
    return {
      hashPrefix: cleanPrefix,
      totalMatches: 0,
      isPwned: false,
      suffixes: [],
    };
  }
}
