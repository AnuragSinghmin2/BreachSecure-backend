import crypto from 'crypto';
import { getBreachProvider } from '../providers';
import { breachCatalogService } from './breachCatalog.service';
import { emailService } from './email.service';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { SearchHistory } from '../models/SearchHistory';
import { EmailVerificationOtp } from '../models/EmailVerificationOtp';
import { AuditLog } from '../models/AuditLog';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { AppError } from '../middleware/error.middleware';
import { BreachItem, BreachSeverity, EmailSearchResponse, SearchHistoryItem } from '@breachradar/shared';
import { logger } from '../utils/logger';

/**
 * Severity weight scoring matrix for data classes.
 * High-sensitivity credentials and financial identifiers heavily elevate exposure risk.
 */
const DATA_CLASS_WEIGHTS: Record<string, number> = {
  // Critical Risk (Weight 10)
  password: 10,
  plaintext: 10,
  financial: 10,
  bank: 10,
  credit: 10,
  card: 10,
  ssn: 10,
  social: 10,
  passport: 10,
  private: 10,
  crypto: 10,
  pin: 10,

  // High Risk (Weight 7)
  hash: 7,
  phone: 7,
  address: 7,
  health: 7,
  medical: 7,
  identity: 7,
  biometric: 7,

  // Medium Risk (Weight 4)
  username: 4,
  ip: 4,
  birth: 4,
  dob: 4,
  security: 4,
  employer: 4,
  job: 4,

  // Low Risk (Weight 1)
  email: 1,
  name: 1,
  gender: 1,
  website: 1,
};

export class EmailSearchService {
  /**
   * Generates a 6-digit numeric OTP.
   */
  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Hashes string using SHA-256 for secure storage.
   */
  private hashString(val: string): string {
    return crypto.createHash('sha256').update(val).digest('hex');
  }

  /**
   * Masks email address to protect privacy (e.g., 'mrityunjay@example.com' -> 'm***y@example.com').
   */
  maskEmail(email: string): string {
    const trimmed = email.trim().toLowerCase();
    const atIndex = trimmed.indexOf('@');
    if (atIndex <= 1) return `***${trimmed.slice(atIndex)}`;

    const userPart = trimmed.slice(0, atIndex);
    const domainPart = trimmed.slice(atIndex);

    if (userPart.length <= 2) {
      return `${userPart[0]}***${domainPart}`;
    }

    return `${userPart[0]}***${userPart[userPart.length - 1]}${domainPart}`;
  }

  /**
   * Transparent Severity Scoring Formula:
   * Score S in [0, 100] calculated as:
   * - Max Data Class Weight (W_max in [1, 10]) contributes up to 60 points: W_max * 6.
   * - Distinct Data Classes Count (D in [1, 15]) contributes up to 25 points: min(25, D * 2.5).
   * - Total Breach Count (B in [1, 50]) contributes up to 15 points: min(15, B * 1.5).
   *
   * Thresholds:
   * - 0 breaches: 0 (Low / Clean)
   * - >= 70: High / Critical Risk
   * - >= 40: Medium Risk
   * - < 40: Low Risk
   */
  computeSeverity(breaches: BreachItem[]): { score: number; label: BreachSeverity } {
    if (!breaches || breaches.length === 0) {
      return { score: 0, label: 'Low' };
    }

    let maxWeight = 1;
    const distinctClasses = new Set<string>();

    for (const b of breaches) {
      for (const dc of b.dataClasses || []) {
        const lower = dc.toLowerCase();
        distinctClasses.add(lower);

        for (const [key, weight] of Object.entries(DATA_CLASS_WEIGHTS)) {
          if (lower.includes(key) && weight > maxWeight) {
            maxWeight = weight;
          }
        }
      }
    }

    const weightComponent = maxWeight * 7; // max 70
    const breadthComponent = Math.min(18, distinctClasses.size * 2); // max 18
    const volumeComponent = Math.min(12, breaches.length * 1.5); // max 12

    const score = Math.min(100, Math.round(weightComponent + breadthComponent + volumeComponent));

    let label: BreachSeverity = 'Low';
    if (score >= 70 || maxWeight === 10) {
      label = maxWeight === 10 ? 'Critical' : 'High';
    } else if (score >= 40) {
      label = 'Medium';
    }

    return { score, label };
  }

  /**
   * Requests a 6-digit ownership verification OTP for searching non-account emails.
   */
  async requestVerificationOtp(currentUser: { id: string; email: string }, targetEmail: string): Promise<{ success: boolean; message: string }> {
    const normalizedTarget = targetEmail.trim().toLowerCase();

    // Searching own account email needs no OTP
    if (normalizedTarget === currentUser.email.toLowerCase()) {
      return { success: true, message: 'You are verified to search your own account email without a code.' };
    }

    const emailHash = this.hashString(normalizedTarget);
    const otp = this.generateOtp();
    const otpHash = this.hashString(otp);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Upsert OTP record
    await EmailVerificationOtp.findOneAndUpdate(
      { userId: currentUser.id, emailHash },
      {
        userId: currentUser.id,
        email: normalizedTarget,
        emailHash,
        otpHash,
        attempts: 0,
        expiresAt,
        verified: false,
      },
      { upsert: true, new: true }
    ).exec();

    // Send code via emailService
    await emailService.sendSearchOtp(normalizedTarget, otp);
    logger.info(`[EmailSearch] Ownership verification OTP generated for target ${this.maskEmail(normalizedTarget)} by user ${currentUser.id}`);

    return {
      success: true,
      message: `A 6-digit verification code was sent to ${this.maskEmail(normalizedTarget)}. Enter the code to unlock results.`,
    };
  }

  /**
   * Verifies the ownership OTP for a target email.
   */
  async verifyOwnershipOtp(userId: string, targetEmail: string, otp: string): Promise<boolean> {
    const normalizedTarget = targetEmail.trim().toLowerCase();
    const emailHash = this.hashString(normalizedTarget);

    const record = await EmailVerificationOtp.findOne({
      userId,
      emailHash,
      expiresAt: { $gt: new Date() },
    }).exec();

    if (!record) {
      throw new AppError(400, 'Verification code has expired or was not requested. Please request a new code.');
    }

    if (record.attempts >= 5) {
      throw new AppError(429, 'Too many invalid attempts. Please request a new verification code.');
    }

    const incomingHash = this.hashString(otp.trim());
    if (record.otpHash !== incomingHash) {
      record.attempts += 1;
      await record.save();
      throw new AppError(400, `Invalid verification code. (${5 - record.attempts} attempts remaining)`);
    }

    record.verified = true;
    record.verifiedAt = new Date();
    await record.save();
    return true;
  }

  /**
   * Enforces monthly search quota per subscription plan via central entitlementsService.
   */
  async checkSearchQuota(userId: string): Promise<void> {
    const resolved = await entitlementsService.resolveForUser(userId);
    if (!resolved.organizationId) return; // Allow fallback if org not initialized

    // Count searches conducted in current billing month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const usedCount = await SearchHistory.countDocuments({
      userId,
      searchedAt: { $gte: startOfMonth },
    });

    if (usedCount >= resolved.limits.searches) {
      throw new AppError(
        403,
        `Monthly search limit reached (${usedCount}/${resolved.limits.searches}). Please upgrade your subscription plan to continue searching.`
      );
    }
  }

  /**
   * Core email search orchestrator with abuse protection, catalog enrichment, and audit logging.
   */
  async searchEmail(
    currentUser: { id: string; email: string; role?: string },
    targetEmail: string,
    otp?: string,
    bypassVerification?: boolean
  ): Promise<EmailSearchResponse> {
    const normalizedTarget = targetEmail.trim().toLowerCase();
    const isOwnEmail = normalizedTarget === currentUser.email.toLowerCase();

    // 1. Abuse Protection: Non-account emails must be ownership-verified unless bypassed
    if (!isOwnEmail && !bypassVerification) {
      if (!otp) {
        // Check if previously verified within the last 15 minutes
        const recentVerified = await EmailVerificationOtp.findOne({
          userId: currentUser.id,
          emailHash: this.hashString(normalizedTarget),
          verified: true,
          verifiedAt: { $gt: new Date(Date.now() - 15 * 60 * 1000) },
        }).exec();

        if (!recentVerified) {
          return {
            email: normalizedTarget,
            maskedEmail: this.maskEmail(normalizedTarget),
            breachCount: 0,
            totalRecords: 0,
            severityScore: 0,
            severityLabel: 'Low',
            exposedDataClasses: [],
            breaches: [],
            searchedAt: new Date().toISOString(),
            requiresVerification: true,
            bypassedVerification: false,
            message: `Ownership verification required. A 6-digit code must be sent to ${this.maskEmail(normalizedTarget)} before searching.`,
          };
        }
      } else {
        // Validate submitted OTP
        await this.verifyOwnershipOtp(currentUser.id, normalizedTarget, otp);
      }
    }

    // 2. Check Plan Quota
    await this.checkSearchQuota(currentUser.id);

    // 3. Lookup Email in Provider (XposedOrNot)
    const provider = getBreachProvider();
    const lookupResult = await provider.lookupEmail(normalizedTarget);

    const rawNames = lookupResult.rawBreachNames || lookupResult.breaches.map((b) => b.name);

    // 4. Enrich Breach Names with Database Catalog
    const enrichedBreaches = await breachCatalogService.enrichBreachNames(rawNames);

    // 5. Calculate Severity & Data Classes
    const { score: severityScore, label: severityLabel } = this.computeSeverity(enrichedBreaches);

    const exposedClassesSet = new Set<string>();
    let totalRecords = 0;

    for (const b of enrichedBreaches) {
      totalRecords += b.recordsCount || 0;
      for (const dc of b.dataClasses || []) {
        exposedClassesSet.add(dc);
      }
    }
    const exposedDataClasses = Array.from(exposedClassesSet);

    const maskedEmail = this.maskEmail(normalizedTarget);
    const emailHash = this.hashString(normalizedTarget);
    const now = new Date();

    // 6. Record Masked History (NEVER plaintext target email)
    await SearchHistory.create({
      userId: currentUser.id,
      maskedEmail,
      emailHash,
      breachCount: enrichedBreaches.length,
      breachNames: enrichedBreaches.map((b) => b.name),
      severity: severityLabel,
      searchedAt: now,
    });

    // 7. Audit Log
    AuditLog.create({
      userId: currentUser.id,
      action: 'EMAIL_SEARCH',
      details: {
        maskedEmail,
        breachCount: enrichedBreaches.length,
        severity: severityLabel,
        isOwnEmail,
        bypassedVerification: Boolean(bypassVerification),
      },
    }).catch((err) => logger.warn(`[EmailSearch] AuditLog write warning: ${err.message}`));

    logger.info(`[EmailSearch] Search completed for ${maskedEmail} by user ${currentUser.id}: ${enrichedBreaches.length} breaches found.`);

    return {
      email: normalizedTarget,
      maskedEmail,
      breachCount: enrichedBreaches.length,
      totalRecords,
      severityScore,
      severityLabel,
      exposedDataClasses,
      breaches: enrichedBreaches,
      searchedAt: now.toISOString(),
      requiresVerification: false,
      bypassedVerification: Boolean(bypassVerification),
    };
  }

  /**
   * Retrieves paginated search history for logged-in user.
   */
  async getSearchHistory(userId: string, page = 1, limit = 10): Promise<{ total: number; page: number; limit: number; totalPages: number; history: SearchHistoryItem[] }> {
    const p = Math.max(1, page);
    const l = Math.max(1, Math.min(50, limit));
    const skip = (p - 1) * l;

    const [total, docs] = await Promise.all([
      SearchHistory.countDocuments({ userId }),
      SearchHistory.find({ userId }).sort({ searchedAt: -1 }).skip(skip).limit(l).exec(),
    ]);

    const history: SearchHistoryItem[] = docs.map((d) => ({
      id: d._id.toString(),
      maskedEmail: d.maskedEmail,
      breachCount: d.breachCount,
      breachNames: d.breachNames,
      severity: d.severity,
      searchedAt: d.searchedAt.toISOString(),
    }));

    return {
      total,
      page: p,
      limit: l,
      totalPages: Math.max(1, Math.ceil(total / l)),
      history,
    };
  }
}

export const emailSearchService = new EmailSearchService();
