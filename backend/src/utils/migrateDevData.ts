import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { User } from '../models/User';
import { Organization } from '../models/Organization';
import { OrganizationMember } from '../models/OrganizationMember';
import { Workspace } from '../models/Workspace';
import { SubscriptionPlan } from '../models/SubscriptionPlan';
import { Subscription } from '../models/Subscription';
import { RefreshToken } from '../models/RefreshToken';
import { DEFAULT_PLANS } from './seedPlans';
import { logger } from './logger';

export interface MigrationSummary {
  beforeCounts: Record<string, number>;
  migratedCounts: Record<string, number>;
  afterCounts: Record<string, number>;
  indexes: Record<string, string[]>;
}

export async function runMigration(): Promise<MigrationSummary> {
  logger.info('================ [BreachRadar Database Migration & Preservation] ================');
  await connectDatabase();

  const collections = [
    { name: 'users', model: User },
    { name: 'organizations', model: Organization },
    { name: 'organizationmembers', model: OrganizationMember },
    { name: 'workspaces', model: Workspace },
    { name: 'subscriptionplans', model: SubscriptionPlan },
    { name: 'subscriptions', model: Subscription },
    { name: 'refreshtokens', model: RefreshToken },
  ];

  // 1. Snapshot Before Counts
  const beforeCounts: Record<string, number> = {};
  for (const { name, model } of collections) {
    beforeCounts[name] = await model.countDocuments();
  }

  logger.info('Current Atlas document counts before migration:');
  for (const [col, count] of Object.entries(beforeCounts)) {
    logger.info(`  • ${col}: ${count} documents`);
  }

  // 2. Ensure default Subscription Plans exist (Upsert, non-destructive)
  logger.info('Verifying and syncing Subscription Plans...');
  let seededPlans = 0;
  for (const planData of DEFAULT_PLANS) {
    const res = await SubscriptionPlan.findOneAndUpdate(
      { slug: planData.slug },
      { $setOnInsert: planData },
      { upsert: true, new: true }
    );
    if (res) seededPlans++;
  }
  logger.info(`Subscription Plans verified: ${DEFAULT_PLANS.length} active plans guaranteed.`);

  // 3. Inspect offline dev_database.json if present
  const devDbPath = path.resolve(process.cwd(), 'data', 'dev_database.json');
  const migratedCounts: Record<string, number> = {
    users: 0,
    organizations: 0,
    organizationmembers: 0,
    workspaces: 0,
    subscriptions: 0,
  };

  if (fs.existsSync(devDbPath)) {
    logger.info(`Found local development database backup at ${devDbPath}. Checking for unmigrated records...`);
    try {
      const raw = fs.readFileSync(devDbPath, 'utf-8');
      const devData = JSON.parse(raw);

      // Map dev IDs (e.g. usr_123) to Mongo ObjectIds if needed, preserving existing ObjectIds
      const userIdMap = new Map<string, mongoose.Types.ObjectId>();
      const orgIdMap = new Map<string, mongoose.Types.ObjectId>();

      // A. Migrate Users
      if (Array.isArray(devData.users)) {
        for (const u of devData.users) {
          const email = (u.email || '').toLowerCase().trim();
          let existing = await User.findOne({ email }).select('+passwordHash');
          if (!existing) {
            const newId = new mongoose.Types.ObjectId();
            userIdMap.set(u.id, newId);
            await User.create({
              _id: newId,
              name: u.name,
              email,
              passwordHash: u.passwordHash,
              emailVerified: u.emailVerified || false,
              signupPersona: u.signupPersona || 'security_professional',
              role: u.role || 'user',
              status: u.status || 'active',
              lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt) : undefined,
              createdAt: u.createdAt ? new Date(u.createdAt) : new Date(),
              updatedAt: u.updatedAt ? new Date(u.updatedAt) : new Date(),
            });
            migratedCounts.users++;
            logger.info(`  [+] Migrated user: ${email}`);
          } else {
            userIdMap.set(u.id, existing._id as mongoose.Types.ObjectId);
            logger.info(`  [=] User already exists in Atlas, preserved: ${email}`);
          }
        }
      }

      // B. Migrate Organizations
      if (Array.isArray(devData.organizations)) {
        for (const o of devData.organizations) {
          let existing = await Organization.findOne({ slug: o.slug });
          const mappedOwnerId = userIdMap.get(o.ownerId) || (await User.findOne({}))?._id;
          if (!existing && mappedOwnerId) {
            const newOrgId = new mongoose.Types.ObjectId();
            orgIdMap.set(o.id, newOrgId);
            const createdOrg = await Organization.create({
              _id: newOrgId,
              name: o.name,
              slug: o.slug,
              ownerId: mappedOwnerId,
              status: o.status || 'active',
              createdAt: o.createdAt ? new Date(o.createdAt) : new Date(),
              updatedAt: o.updatedAt ? new Date(o.updatedAt) : new Date(),
            });

            // Ensure OrganizationMember exists for owner
            await OrganizationMember.findOneAndUpdate(
              { organizationId: createdOrg._id, userId: mappedOwnerId },
              {
                $setOnInsert: {
                  organizationId: createdOrg._id,
                  userId: mappedOwnerId,
                  role: 'owner',
                  status: 'active',
                },
              },
              { upsert: true }
            );

            migratedCounts.organizations++;
            migratedCounts.organizationmembers++;
            logger.info(`  [+] Migrated organization: ${o.name} (${o.slug})`);
          } else if (existing) {
            orgIdMap.set(o.id, existing._id as mongoose.Types.ObjectId);
            logger.info(`  [=] Organization already exists in Atlas, preserved: ${o.slug}`);
          }
        }
      }

      // C. Migrate Workspaces
      if (Array.isArray(devData.workspaces)) {
        for (const w of devData.workspaces) {
          const mappedOrgId = orgIdMap.get(w.organizationId);
          if (mappedOrgId) {
            const existing = await Workspace.findOne({ organizationId: mappedOrgId, slug: w.slug });
            if (!existing) {
              await Workspace.create({
                organizationId: mappedOrgId,
                name: w.name,
                slug: w.slug,
                status: w.status || 'active',
                createdAt: w.createdAt ? new Date(w.createdAt) : new Date(),
                updatedAt: w.updatedAt ? new Date(w.updatedAt) : new Date(),
              });
              migratedCounts.workspaces++;
              logger.info(`  [+] Migrated workspace: ${w.name} for org ${mappedOrgId}`);
            } else {
              logger.info(`  [=] Workspace already exists in Atlas, preserved: ${w.slug}`);
            }
          }
        }
      }

      // D. Ensure Free Subscriptions for Orgs
      const freePlan = await SubscriptionPlan.findOne({ slug: 'free' });
      if (freePlan) {
        const allOrgs = await Organization.find({});
        for (const org of allOrgs) {
          const existingSub = await Subscription.findOne({ organizationId: org._id });
          if (!existingSub) {
            await Subscription.create({
              organizationId: org._id,
              planId: freePlan._id,
              status: 'active',
              billingCycle: 'monthly',
              provider: 'free_tier',
              currentPeriodStart: new Date(),
              currentPeriodEnd: new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000),
            });
            migratedCounts.subscriptions++;
            logger.info(`  [+] Created default subscription for organization: ${org.name}`);
          }
        }
      }
    } catch (fileErr) {
      logger.warn(`Could not parse local dev_database.json: ${fileErr instanceof Error ? fileErr.message : fileErr}`);
    }
  }

  // 4. Snapshot After Counts
  const afterCounts: Record<string, number> = {};
  for (const { name, model } of collections) {
    afterCounts[name] = await model.countDocuments();
  }

  // 5. Audit Collection Indexes
  const indexes: Record<string, string[]> = {};
  for (const { name, model } of collections) {
    try {
      const idxList = await model.collection.indexes();
      indexes[name] = idxList.map((idx) => Object.keys(idx.key).join(', '));
    } catch {
      indexes[name] = ['(collection not yet created in MongoDB)'];
    }
  }

  logger.info('================ [Migration Audit Complete] ================');
  logger.info('Final document counts in Atlas:');
  for (const [col, count] of Object.entries(afterCounts)) {
    logger.info(`  • ${col}: ${count} (was ${beforeCounts[col]}, +${migratedCounts[col] || 0} migrated)`);
  }

  return { beforeCounts, migratedCounts, afterCounts, indexes };
}

if (require.main === module) {
  runMigration()
    .then(async () => {
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Migration failed:', err);
      await disconnectDatabase();
      process.exit(1);
    });
}

