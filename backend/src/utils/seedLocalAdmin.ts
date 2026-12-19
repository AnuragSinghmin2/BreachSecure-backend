import { connectDatabase, disconnectDatabase, parseAndNormalizeMongoUri, sanitizeMongoUri } from '../config/database';
import { env } from '../config/env';
import { User } from '../models/User';
import { comparePassword, hashPassword } from './password';

const TARGET_DATABASE = 'breachradar_admin_ui_local';

function assertSafeTarget(): void {
  if (env.NODE_ENV !== 'development') {
    throw new Error('Local admin seeding is allowed only when NODE_ENV=development.');
  }

  const { hostname, dbName } = parseAndNormalizeMongoUri(env.MONGODB_URI);
  if (!['localhost', '127.0.0.1', '::1'].includes((hostname || '').replace(/:\d+$/, ''))) {
    throw new Error('Local admin seeding requires a MongoDB host on this machine.');
  }
  if (dbName !== TARGET_DATABASE) {
    throw new Error(`Local admin seeding requires database "${TARGET_DATABASE}".`);
  }
}

async function main(): Promise<void> {
  assertSafeTarget();

  const email = process.env.LOCAL_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.LOCAL_SUPER_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('Set LOCAL_SUPER_ADMIN_EMAIL and LOCAL_SUPER_ADMIN_PASSWORD in the environment.');
  }
  if (password.length < 12) {
    throw new Error('LOCAL_SUPER_ADMIN_PASSWORD must be at least 12 characters.');
  }

  await connectDatabase();
  try {
    const existing = await User.findOne({ email }).select('+passwordHash');
    if (existing) {
      const passwordMatches = await comparePassword(password, existing.passwordHash);
      if (
        existing.role !== 'super_admin' ||
        existing.status !== 'active' ||
        existing.emailVerified !== true ||
        !passwordMatches
      ) {
        throw new Error('An account with the seed email already exists but does not match the requested seed state. No changes made.');
      }

      console.log(`Local super_admin already seeded for ${existing.email}; no changes made.`);
      return;
    }

    await User.create({
      name: 'BreachRadar Local Admin',
      email,
      passwordHash: await hashPassword(password),
      emailVerified: true,
      role: 'super_admin',
      status: 'active',
    });
    console.log(`Created local super_admin account for ${email}.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(sanitizeMongoUri(message));
  process.exitCode = 1;
});
