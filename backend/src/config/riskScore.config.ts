import { RiskScoreDto, RiskScoreInputsDto } from '@breachradar/shared';

export const RISK_SCORE_CONFIG = {
  // Maximum points allotted to each risk component (Total max = 100)
  WEIGHTS: {
    EXPOSED_ITEMS_MAX: 35,
    UNRESOLVED_ALERTS_MAX: 25,
    SEVERITY_MAX: 20,
    SENSITIVE_DATA_MAX: 20,
  },
  SEVERITY_POINTS: {
    Critical: 10,
    High: 5,
    Medium: 2,
    Low: 1,
  },
  // Sensitive data class keywords that elevate credential & identity threat
  SENSITIVE_DATA_KEYWORDS: [
    'password',
    'hash',
    'financial',
    'credit',
    'bank',
    'card',
    'ssn',
    'social security',
    'passport',
    'identity',
    'pin',
    'secret',
    'token',
    'biometric',
  ],
  LEVELS: [
    { min: 81, max: 100, label: 'Critical Risk' },
    { min: 61, max: 80, label: 'High Risk' },
    { min: 26, max: 60, label: 'Medium Risk' },
    { min: 1, max: 25, label: 'Low Risk' },
    { min: 0, max: 0, label: 'No known exposure found' },
  ],
};

/**
 * Pure calculation function for Risk Score.
 * Rule: Never show "clean", "low risk" or any score for data that does not exist.
 * If user has no scanned items, value must be null and level "Not enough data yet".
 */
export function calculateRiskScore(inputs: RiskScoreInputsDto): RiskScoreDto {
  if (inputs.scannedItems === 0) {
    return {
      value: null,
      level: 'Not enough data yet',
      explanation:
        'No scanned targets found. Add and verify targets in your watchlist to calculate your security risk score.',
      inputs,
    };
  }

  // If 0 exposed items and 0 unread alerts and 0 severity points:
  if (
    inputs.exposedItems === 0 &&
    inputs.unreadNewAlerts === 0 &&
    inputs.criticalAlerts === 0 &&
    inputs.highAlerts === 0
  ) {
    return {
      value: 0,
      level: 'No known exposure found',
      explanation: `All ${inputs.scannedItems} monitored asset(s) showed no known breach exposures in our checked data sources.`,
      inputs,
    };
  }

  // 1. Exposed Items Component (max 35)
  const exposedRatio = inputs.exposedItems / inputs.scannedItems;
  const exposedPoints = Math.min(
    RISK_SCORE_CONFIG.WEIGHTS.EXPOSED_ITEMS_MAX,
    Math.round(exposedRatio * 25 + Math.min(10, inputs.exposedItems * 3))
  );

  // 2. Unresolved New Alerts Component (max 25)
  const unresolvedPoints = Math.min(
    RISK_SCORE_CONFIG.WEIGHTS.UNRESOLVED_ALERTS_MAX,
    inputs.unreadNewAlerts * 5
  );

  // 3. Severity Component (max 20)
  const severityPoints = Math.min(
    RISK_SCORE_CONFIG.WEIGHTS.SEVERITY_MAX,
    inputs.criticalAlerts * 10 + inputs.highAlerts * 5
  );

  // 4. Sensitive Data Classes Component (max 20)
  const sensitivePoints = Math.min(
    RISK_SCORE_CONFIG.WEIGHTS.SENSITIVE_DATA_MAX,
    inputs.sensitiveDataClassesCount * 5
  );

  const rawScore = exposedPoints + unresolvedPoints + severityPoints + sensitivePoints;
  const value = Math.max(1, Math.min(100, Math.round(rawScore)));

  let level = 'Medium Risk';
  if (value >= 81) level = 'Critical Risk';
  else if (value >= 61) level = 'High Risk';
  else if (value >= 26) level = 'Medium Risk';
  else level = 'Low Risk';

  // Construct descriptive explanation from the inputs
  const drivers: string[] = [];
  if (inputs.exposedItems > 0) {
    drivers.push(`${inputs.exposedItems} exposed item(s)`);
  }
  if (inputs.unreadNewAlerts > 0) {
    drivers.push(`${inputs.unreadNewAlerts} unread alert(s)`);
  }
  if (inputs.criticalAlerts > 0 || inputs.highAlerts > 0) {
    drivers.push(`${inputs.criticalAlerts + inputs.highAlerts} critical/high severity breach(es)`);
  }
  if (inputs.sensitiveDataClassesCount > 0) {
    drivers.push(
      `${inputs.sensitiveDataClassesCount} sensitive data type(s) leaked (${inputs.sensitiveDataClasses.slice(0, 3).join(', ')})`
    );
  }

  const explanation = `Risk score is ${value}/100 (${level}) driven by ${drivers.join(', ')}.`;

  return {
    value,
    level,
    explanation,
    inputs,
  };
}
