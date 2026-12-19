import {
  AlertSeverityLevel,
  DarkWebCoverageResult,
  DarkWebMention,
  DarkWebMentionsResult,
  IntelFindingCategory,
  IntelFindingType,
  WatchlistType,
} from '@breachradar/shared';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface DarkWebSearchOptions {
  limit?: number;
  sources?: string[];
  since?: string;
}

export interface ThreatIntelFindingCandidate {
  externalKey: string;
  source: string;
  sourceLabel: string;
  category: IntelFindingCategory;
  type: IntelFindingType;
  title: string;
  matchedQuery: string;
  severity: AlertSeverityLevel;
  snippet: string;
  referenceUrl?: string;
  detectedAt: Date;
}

/**
 * Standard interface for Threat Intelligence, Paste Monitoring, and OSINT providers.
 * Mirrors BreachProvider so commercial or public sources swap cleanly without mock data.
 */
export interface DarkWebProvider {
  readonly name: string;
  readonly isConfigured: boolean;

  /**
   * Searches configured public paste, catalog, and threat-intel feeds for mentions.
   */
  searchMentions(query: string, options?: DarkWebSearchOptions): Promise<DarkWebMentionsResult>;

  /**
   * Produces normalized, masked finding candidates for a specific Watchlist target
   * (keyword/brand, domain, or email).
   */
  searchForWatchlistTarget?(
    targetType: WatchlistType,
    targetValue: string,
    options?: DarkWebSearchOptions
  ): Promise<ThreatIntelFindingCandidate[]>;

  /**
   * Retrieves operational coverage metrics and supported source types.
   */
  getCoverage(): Promise<DarkWebCoverageResult>;
}

/**
 * Default fallback provider when threat-intel scanning is explicitly disabled (THREAT_INTEL_PROVIDER=none).
 */
export class NotConfiguredDarkWebProvider implements DarkWebProvider {
  readonly name = 'NotConfigured';
  readonly isConfigured = false;

  async searchMentions(
    query: string,
    _options?: DarkWebSearchOptions
  ): Promise<DarkWebMentionsResult> {
    logger.debug(`[DarkWebProvider] searchMentions called for query: "${query}", but no provider is configured.`);
    return {
      status: 'provider_not_configured',
      supported: false,
      mentions: [],
      total: 0,
      message:
        'Dark web monitoring is not available with the current data source. A threat-intelligence provider is required.',
      providerName: this.name,
    };
  }

  async searchForWatchlistTarget(): Promise<ThreatIntelFindingCandidate[]> {
    return [];
  }

  async getCoverage(): Promise<DarkWebCoverageResult> {
    return {
      status: 'provider_not_configured',
      supported: false,
      providerName: 'None',
      sourcesMonitored: [],
      message:
        'Dark web monitoring is not available with the current data source. A threat-intelligence provider is required.',
    };
  }
}

let activeDarkWebProvider: DarkWebProvider | null = null;

/**
 * Retrieves the currently active DarkWebProvider based on THREAT_INTEL_PROVIDER.
 * Defaults to PublicOsintThreatProvider unless THREAT_INTEL_PROVIDER='none'.
 */
export function getDarkWebProvider(): DarkWebProvider {
  if (activeDarkWebProvider) {
    return activeDarkWebProvider;
  }

  if (env.THREAT_INTEL_PROVIDER === 'none') {
    activeDarkWebProvider = new NotConfiguredDarkWebProvider();
    return activeDarkWebProvider;
  }

  // Lazy-import avoids circular dependency with PublicOsintThreatProvider
  const { PublicOsintThreatProvider } = require('./PublicOsintThreatProvider');
  const provider: DarkWebProvider = new PublicOsintThreatProvider();
  activeDarkWebProvider = provider;
  return provider;
}

/**
 * Overrides the active DarkWebProvider (useful for tests or custom plugins).
 */
export function setDarkWebProvider(provider: DarkWebProvider | null): void {
  activeDarkWebProvider = provider;
}
