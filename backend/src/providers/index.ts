import { BreachProvider } from './BreachProvider.interface';
import { NotConfiguredBreachProvider } from './NotConfiguredBreachProvider';
import { LocalDevBreachProvider } from './LocalDevBreachProvider';
import { XposedOrNotBreachProvider } from './XposedOrNotBreachProvider';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export * from './types';
export * from './BreachProvider.interface';
export * from './NotConfiguredBreachProvider';
export * from './LocalDevBreachProvider';
export * from './XposedOrNotBreachProvider';
export * from './HaveIBeenPwnedProvider';
export * from './DarkWebProvider';
export * from './PublicOsintThreatProvider';

let activeProvider: BreachProvider | null = null;

/**
 * Returns the currently active breach intelligence provider.
 * Provider selection configured via BREACH_PROVIDER:
 *   - 'xposedornot' (default): Real public free intelligence from XposedOrNot
 *   - 'none': Safe fallback that does not crash when no provider is active
 *   - 'local': Mock provider for offline automated tests (never exposed to real users in production)
 */
export function getBreachProvider(): BreachProvider {
  if (activeProvider) {
    return activeProvider;
  }

  const selection = env.BREACH_PROVIDER;

  if (selection === 'local') {
    if (env.IS_PRODUCTION) {
      logger.error('[BreachProvider] LocalDev provider is blocked in production. Falling back to NotConfigured.');
      activeProvider = new NotConfiguredBreachProvider();
      return activeProvider;
    }
    activeProvider = new LocalDevBreachProvider();
    logger.info(`[BreachProvider] Initialized active provider: ${activeProvider.name}`);
    return activeProvider;
  }

  if (selection === 'none') {
    activeProvider = new NotConfiguredBreachProvider();
    logger.info(`[BreachProvider] Initialized fallback provider: ${activeProvider.name}`);
    return activeProvider;
  }

  // Default: 'xposedornot'
  activeProvider = new XposedOrNotBreachProvider();
  logger.info(`[BreachProvider] Initialized active provider: ${activeProvider.name}`);
  return activeProvider;
}

/**
 * Allows injecting or overriding the active provider (e.g. in unit tests or when setting custom API keys).
 */
export function setBreachProvider(provider: BreachProvider): void {
  activeProvider = provider;
  logger.info(`[BreachProvider] Provider manually set to: ${provider.name}`);
}

/**
 * Resets active provider to null (useful between unit tests).
 */
export function resetBreachProvider(): void {
  activeProvider = null;
}
