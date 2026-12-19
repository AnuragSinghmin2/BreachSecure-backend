import { Types } from 'mongoose';
import { WatchlistItem, IWatchlistItemDocument } from '../models/WatchlistItem';
import { EmailVerificationOtp } from '../models/EmailVerificationOtp';
import { emailSearchService } from './emailSearch.service';
import { organizationService } from './organization.service';
import { entitlementsService } from './entitlements.service';
import { WATCHLIST_CONFIG } from '../config/watchlist.config';
import { hashWatchlistValue, maskWatchlistValue } from '../utils/encryption';
import { writeAudit } from '../utils/audit';
import { AppError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';
import {
  WatchlistType,
  WatchlistStatus,
  WatchlistRiskLevel,
  WatchlistItemDto,
  WatchlistStats,
  WatchlistQueryFilter,
  WatchlistListResponse,
  CreateWatchlistItemInput,
  BulkCreateWatchlistResult,
} from '@breachradar/shared';

export class WatchlistService {
  /**
   * Retrieves the maximum allowed watchlist items for a user based on their active plan.
   */
  async getUserWatchlistLimit(userId: string): Promise<number> {
    const resolved = await entitlementsService.resolveForUser(userId);
    return resolved.limits.watchlistSize;
  }

  /**
   * Aggregates live statistical metrics across all watchlist items owned by the user.
   */
  async getStats(userId: string): Promise<WatchlistStats> {
    const ownerObjectId = new Types.ObjectId(userId);
    const maxLimit = await this.getUserWatchlistLimit(userId);

    const [total, active, paused, unverified, compromised, typeAgg, riskAgg] = await Promise.all([
      WatchlistItem.countDocuments({ owner: ownerObjectId }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, status: 'active' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, status: 'paused' }),
      WatchlistItem.countDocuments({ owner: ownerObjectId, status: 'unverified' }),
      WatchlistItem.countDocuments({
        owner: ownerObjectId,
        $or: [{ lastResultCount: { $gt: 0 } }, { riskLevel: { $in: ['High', 'Medium'] } }],
      }),
      WatchlistItem.aggregate([
        { $match: { owner: ownerObjectId } },
        { $group: { _id: '$type', count: { $sum: 1 } } },
      ]),
      WatchlistItem.aggregate([
        { $match: { owner: ownerObjectId } },
        { $group: { _id: '$riskLevel', count: { $sum: 1 } } },
      ]),
    ]);

    const typeCounts: Record<WatchlistType, number> = {
      email: 0,
      domain: 0,
      keyword: 0,
      ip: 0,
    };
    for (const t of typeAgg) {
      if (t._id in typeCounts) {
        typeCounts[t._id as WatchlistType] = t.count;
      }
    }

    const riskCounts: Record<WatchlistRiskLevel, number> = {
      High: 0,
      Medium: 0,
      Low: 0,
      'No Risk': 0,
    };
    for (const r of riskAgg) {
      if (r._id in riskCounts) {
        riskCounts[r._id as WatchlistRiskLevel] = r.count;
      }
    }

    const usagePercentage = maxLimit > 0 ? Math.min(100, Math.round((total / maxLimit) * 100)) : 100;

    return {
      total,
      active,
      paused,
      unverified,
      compromised,
      maxLimit,
      usagePercentage,
      typeCounts,
      riskCounts,
    };
  }

  /**
   * Lists watchlist items with pagination, multi-criteria filtering, sorting, and user-level isolation.
   */
  async listItems(userId: string, filter: WatchlistQueryFilter): Promise<WatchlistListResponse> {
    const ownerObjectId = new Types.ObjectId(userId);
    const query: any = { owner: ownerObjectId };

    // 1. Type Filter
    if (filter.type && filter.type !== 'all') {
      query.type = filter.type;
    }

    // 2. Status Filter
    if (filter.status && filter.status !== 'all') {
      if (filter.status === 'compromised') {
        query.$or = [{ lastResultCount: { $gt: 0 } }, { riskLevel: { $in: ['High', 'Medium'] } }];
      } else {
        query.status = filter.status;
      }
    }

    // 3. Risk Level Filter
    if (filter.riskLevel && filter.riskLevel !== 'all') {
      query.riskLevel = filter.riskLevel;
    }

    // 4. Search Filter (matches notes, or deterministic hash of search term)
    if (filter.search && filter.search.trim()) {
      const term = filter.search.trim().toLowerCase();
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const termHash = hashWatchlistValue(term);

      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { notes: { $regex: escaped, $options: 'i' } },
          { valueHash: termHash },
        ],
      });
    }

    // 5. Sorting
    const sort: any = {};
    const sortOrder = filter.sortOrder === 'asc' ? 1 : -1;
    if (filter.sortBy === 'lastCheckedAt') {
      sort.lastCheckedAt = sortOrder;
    } else if (filter.sortBy === 'lastResultCount') {
      sort.lastResultCount = sortOrder;
    } else {
      sort.createdAt = sortOrder;
    }

    const page = Math.max(1, Number(filter.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(filter.limit) || 10));
    const skip = (page - 1) * limit;

    const [total, docs, stats] = await Promise.all([
      WatchlistItem.countDocuments(query),
      WatchlistItem.find(query).sort(sort).skip(skip).limit(limit).exec(),
      this.getStats(userId),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const items: WatchlistItemDto[] = docs.map((d) => this.mapToDto(d));

    return {
      items,
      total,
      page,
      limit,
      totalPages,
      stats,
    };
  }

  /**
   * Retrieves single item ensuring ownership isolation.
   */
  async getItemById(userId: string, itemId: string): Promise<WatchlistItemDto> {
    if (!Types.ObjectId.isValid(itemId)) {
      throw new AppError(400, 'Invalid watchlist item ID format.');
    }

    const item = await WatchlistItem.findOne({
      _id: new Types.ObjectId(itemId),
      owner: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId,
    }).exec();

    if (!item) {
      throw new AppError(404, 'Watchlist item not found.');
    }

    return this.mapToDto(item);
  }

  /**
   * Adds a new item to the user's watchlist with strict plan limit and ownership verification.
   */
  async createItem(
    currentUser: { id: string; email: string; role?: string },
    input: CreateWatchlistItemInput
  ): Promise<{ item?: WatchlistItemDto; requiresVerification?: boolean; message?: string }> {
    const ownerObjectId = new Types.ObjectId(currentUser.id);
    const normalizedValue = input.value.trim().toLowerCase();
    const valueHash = hashWatchlistValue(normalizedValue);

    // 1. Quota Enforcement
    const [currentCount, limit] = await Promise.all([
      WatchlistItem.countDocuments({ owner: ownerObjectId }),
      this.getUserWatchlistLimit(currentUser.id),
    ]);

    if (currentCount >= limit) {
      throw new AppError(
        403,
        `Watchlist limit reached (${currentCount}/${limit} targets). Please upgrade your plan to monitor additional assets.`
      );
    }

    // 2. Duplicate Detection
    const existing = await WatchlistItem.findOne({
      owner: ownerObjectId,
      type: input.type,
      valueHash,
    }).exec();

    if (existing) {
      throw new AppError(409, `This ${input.type} target is already in your watchlist.`);
    }

    let status: WatchlistStatus = 'active';

    // 3. Ownership Rule for Email Targets
    if (input.type === 'email') {
      const isOwnEmail = normalizedValue === currentUser.email.toLowerCase();

      if (!isOwnEmail && !input.bypassVerification) {
        if (!input.otp) {
          // Check if previously verified within the last 15 minutes
          const recentVerified = await EmailVerificationOtp.findOne({
            userId: currentUser.id,
            emailHash: valueHash,
            verified: true,
            verifiedAt: { $gt: new Date(Date.now() - 15 * 60 * 1000) },
          }).exec();

          if (!recentVerified) {
            return {
              requiresVerification: true,
              message: `Ownership verification required. A 6-digit confirmation code must be sent to ${maskWatchlistValue('email', normalizedValue)} before adding it to surveillance.`,
            };
          }
        } else {
          // Verify provided OTP
          await emailSearchService.verifyOwnershipOtp(currentUser.id, normalizedValue, input.otp);
        }
      }
    }

    // 4. Domain Items: set as unverified until Step 4 verification exists
    if (input.type === 'domain') {
      status = 'unverified';
    }

    // 5. Create Item
    const doc = new WatchlistItem({
      owner: ownerObjectId,
      type: input.type,
      status,
      riskLevel: 'No Risk',
      lastResultCount: 0,
      notes: input.notes || '',
    });
    // Use virtual setter for transparent AES-256-GCM encryption & hash generation
    doc.value = normalizedValue;
    await doc.save();

    // 6. Audit Logging with MASKED value (never raw value)
    await writeAudit({
      actor: { id: currentUser.id, email: currentUser.email, role: currentUser.role },
      action: 'WATCHLIST_ITEM_CREATE',
      resource: 'watchlist',
      resourceId: doc._id.toString(),
      meta: {
        type: input.type,
        maskedValue: maskWatchlistValue(input.type, normalizedValue),
        status,
        bypassedVerification: Boolean(input.bypassVerification),
      },
    }).catch((err) => logger.warn(`[Watchlist] AuditLog warning: ${err.message}`));

    return { item: this.mapToDto(doc) };
  }

  /**
   * Updates an item's status or description/notes.
   */
  async updateItem(
    userId: string,
    itemId: string,
    input: { status?: WatchlistStatus; notes?: string }
  ): Promise<WatchlistItemDto> {
    if (!Types.ObjectId.isValid(itemId)) {
      throw new AppError(400, 'Invalid watchlist item ID format.');
    }

    const item = await WatchlistItem.findOne({
      _id: new Types.ObjectId(itemId),
      owner: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId,
    }).exec();

    if (!item) {
      throw new AppError(404, 'Watchlist item not found or you do not have permission to modify it.');
    }

    if (input.status) {
      // Domain items cannot be set to active directly without verification
      if (item.type === 'domain' && input.status === 'active' && item.status === 'unverified') {
        throw new AppError(400, 'Domain items must be ownership-verified before they can be activated.');
      }
      item.status = input.status;
    }

    if (typeof input.notes === 'string') {
      item.notes = input.notes.trim();
    }

    await item.save();

    await writeAudit({
      actor: { id: userId },
      action: 'WATCHLIST_ITEM_UPDATE',
      resource: 'watchlist',
      resourceId: item._id.toString(),
      meta: {
        status: item.status,
      },
    }).catch((err) => logger.warn(`[Watchlist] AuditLog warning: ${err.message}`));

    return this.mapToDto(item);
  }

  /**
   * Pauses surveillance on a watchlist item.
   */
  async pauseItem(userId: string, itemId: string): Promise<WatchlistItemDto> {
    return this.updateItem(userId, itemId, { status: 'paused' });
  }

  /**
   * Resumes surveillance on a paused watchlist item.
   */
  async resumeItem(userId: string, itemId: string): Promise<WatchlistItemDto> {
    const item = await WatchlistItem.findOne({
      _id: new Types.ObjectId(itemId),
      owner: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId,
    }).exec();

    if (!item) {
      throw new AppError(404, 'Watchlist item not found.');
    }

    // Resume to unverified for domain, active for others
    const newStatus: WatchlistStatus = item.type === 'domain' ? 'unverified' : 'active';
    item.status = newStatus;
    await item.save();

    return this.mapToDto(item);
  }

  /**
   * Deletes a watchlist item ensuring ownership isolation.
   */
  async deleteItem(userId: string, itemId: string): Promise<void> {
    if (!Types.ObjectId.isValid(itemId)) {
      throw new AppError(400, 'Invalid watchlist item ID format.');
    }

    const item = await WatchlistItem.findOneAndDelete({
      _id: new Types.ObjectId(itemId),
      owner: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : userId,
    }).exec();

    if (!item) {
      throw new AppError(404, 'Watchlist item not found or you do not have permission to delete it.');
    }

    await writeAudit({
      actor: { id: userId },
      action: 'WATCHLIST_ITEM_DELETE',
      resource: 'watchlist',
      resourceId: itemId,
      meta: {
        type: item.type,
      },
    }).catch((err) => logger.warn(`[Watchlist] AuditLog warning: ${err.message}`));
  }

  /**
   * Bulk creates watchlist targets from a CSV or list with strict quota and boundary enforcement.
   */
  async bulkCreate(
    currentUser: { id: string; email: string; role?: string },
    itemsToCreate: Array<{ type: WatchlistType; value: string; notes?: string }>
  ): Promise<BulkCreateWatchlistResult> {
    const ownerObjectId = new Types.ObjectId(currentUser.id);
    const maxBulk = WATCHLIST_CONFIG.MAX_BULK_IMPORT;

    if (itemsToCreate.length > maxBulk) {
      throw new AppError(400, `Cannot import more than ${maxBulk} targets in a single operation.`);
    }

    const [currentCount, limit] = await Promise.all([
      WatchlistItem.countDocuments({ owner: ownerObjectId }),
      this.getUserWatchlistLimit(currentUser.id),
    ]);

    const remainingQuota = Math.max(0, limit - currentCount);
    if (remainingQuota <= 0) {
      throw new AppError(
        403,
        `Watchlist limit reached (${currentCount}/${limit}). Cannot import additional targets.`
      );
    }

    const createdItems: WatchlistItemDto[] = [];
    const errors: Array<{ value: string; reason: string }> = [];
    let skippedCount = 0;

    for (const rawItem of itemsToCreate) {
      if (createdItems.length >= remainingQuota) {
        skippedCount++;
        errors.push({
          value: rawItem.value,
          reason: 'Plan watchlist quota reached for remaining items.',
        });
        continue;
      }

      const normalized = (rawItem.value || '').trim().toLowerCase();
      if (!normalized) {
        skippedCount++;
        errors.push({ value: rawItem.value, reason: 'Empty target value.' });
        continue;
      }

      const valHash = hashWatchlistValue(normalized);
      const isDuplicate = await WatchlistItem.findOne({
        owner: ownerObjectId,
        type: rawItem.type,
        valueHash: valHash,
      }).exec();

      if (isDuplicate) {
        skippedCount++;
        errors.push({ value: normalized, reason: 'Target already exists in watchlist.' });
        continue;
      }

      let status: WatchlistStatus = 'active';

      // For email in bulk: allow if own account email or store as unverified/skip
      if (rawItem.type === 'email') {
        const isOwn = normalized === currentUser.email.toLowerCase();
        if (!isOwn) {
          // In bulk import, non-account emails without prior OTP verification are flagged
          const recentVerified = await EmailVerificationOtp.findOne({
            userId: currentUser.id,
            emailHash: valHash,
            verified: true,
          }).exec();

          if (!recentVerified) {
            skippedCount++;
            errors.push({
              value: normalized,
              reason: 'Non-account email requires ownership verification before surveillance.',
            });
            continue;
          }
        }
      }

      if (rawItem.type === 'domain') {
        status = 'unverified';
      }

      const doc = new WatchlistItem({
        owner: ownerObjectId,
        type: rawItem.type,
        status,
        riskLevel: 'No Risk',
        lastResultCount: 0,
        notes: rawItem.notes || '',
      });
      doc.value = normalized;
      await doc.save();

      createdItems.push(this.mapToDto(doc));
    }

    await writeAudit({
      actor: { id: currentUser.id, email: currentUser.email, role: currentUser.role },
      action: 'WATCHLIST_BULK_CREATE',
      resource: 'watchlist',
      meta: {
        createdCount: createdItems.length,
        skippedCount,
      },
    }).catch((err) => logger.warn(`[Watchlist] AuditLog warning: ${err.message}`));

    return {
      createdCount: createdItems.length,
      skippedCount,
      errors,
      items: createdItems,
    };
  }

  /**
   * Bulk deletes targets ensuring only owned items are deleted.
   */
  async bulkDelete(userId: string, ids: string[]): Promise<{ deletedCount: number }> {
    const validIds = ids
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    if (validIds.length === 0) {
      return { deletedCount: 0 };
    }

    const res = await WatchlistItem.deleteMany({
      _id: { $in: validIds },
      owner: new Types.ObjectId(userId),
    }).exec();

    await writeAudit({
      actor: { id: userId },
      action: 'WATCHLIST_BULK_DELETE',
      resource: 'watchlist',
      meta: {
        requestedCount: ids.length,
        deletedCount: res.deletedCount || 0,
      },
    }).catch((err) => logger.warn(`[Watchlist] AuditLog warning: ${err.message}`));

    return { deletedCount: res.deletedCount || 0 };
  }

  /**
   * Maps a Mongoose document to a clean client-safe DTO.
   */
  private mapToDto(doc: IWatchlistItemDocument): WatchlistItemDto {
    return {
      id: doc._id.toString(),
      type: doc.type,
      value: doc.value, // Transparently decrypted via virtual getter
      status: doc.status,
      riskLevel: doc.riskLevel,
      scanState: doc.scanState || (doc.type === 'email' ? 'never_scanned' : 'not_supported'),
      scanError: doc.scanError || undefined,
      lastCheckedAt: doc.lastCheckedAt ? doc.lastCheckedAt.toISOString() : null,
      lastResultCount: doc.lastResultCount || 0,
      notes: doc.notes || '',
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }
}

export const watchlistService = new WatchlistService();
