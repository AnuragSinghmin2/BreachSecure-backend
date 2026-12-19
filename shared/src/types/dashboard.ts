import { AlertDto, ScanDto } from './index';

export interface WatchlistCountsDto {
  total: number;
  active: number;
  clean: number;
  exposed: number;
  scanFailed: number;
  notSupported: number;
  neverScanned: number;
}

export interface DashboardCountsDto {
  watchlist: WatchlistCountsDto;
  unreadAlerts: number;
  baselineAlerts: number;
  resolvedAlerts: number;
}

export interface SearchUsageDto {
  thisMonth: number;
  quotaLimit: number;
  quotaRemaining: number;
}

export interface PasswordChecksSummaryDto {
  total: number;
  pwned: number;
  clean: number;
}

export interface TopDataClassDto {
  name: string;
  count: number;
}

export interface ExposureOverviewDto {
  itemsExposed: number;
  totalBreaches: number;
  topDataClasses: TopDataClassDto[];
}

export interface ExposureOverTimeDto {
  period: string;
  newAlerts: number;
  baselineAlerts: number;
  total: number;
}

export interface RiskScoreInputsDto {
  scannedItems: number;
  exposedItems: number;
  cleanItems: number;
  unreadNewAlerts: number;
  criticalAlerts: number;
  highAlerts: number;
  sensitiveDataClassesCount: number;
  sensitiveDataClasses: string[];
}

export interface RiskScoreDto {
  value: number | null;
  level: string;
  explanation: string;
  inputs: RiskScoreInputsDto;
}

export interface DashboardSummaryDto {
  counts: DashboardCountsDto;
  searches: SearchUsageDto;
  passwordChecks: PasswordChecksSummaryDto;
  exposureOverview: ExposureOverviewDto;
  exposuresOverTime: ExposureOverTimeDto[];
  recentAlerts: AlertDto[];
  recentScans: ScanDto[];
  riskScore: RiskScoreDto;
  cachedAt?: string;
}
