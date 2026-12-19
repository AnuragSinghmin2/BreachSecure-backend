import { UserRole } from '@breachradar/shared';
import { connectDatabase, disconnectDatabase, parseAndNormalizeMongoUri, sanitizeMongoUri } from '../config/database';
import { env } from '../config/env';
import { User } from '../models/User';

const promotableRoles: UserRole[] = ['user', 'admin'];

interface Options {
  email?: string;
  apply: boolean;
  expectedRole?: UserRole;
  confirmEmail?: string;
}

function readOptions(args: string[]): Options {
  const configuredRole = process.env.SUPER_ADMIN_EXPECTED_ROLE;
  if (configuredRole && configuredRole !== 'user' && configuredRole !== 'admin') {
    throw new Error('SUPER_ADMIN_EXPECTED_ROLE must be user or admin.');
  }
  const expectedRole: UserRole | undefined =
    configuredRole === 'user' || configuredRole === 'admin' ? configuredRole : undefined;
  const options: Options = {
    email: process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase(),
    apply: process.env.SUPER_ADMIN_BOOTSTRAP_APPLY === 'true',
    expectedRole,
    confirmEmail: process.env.SUPER_ADMIN_CONFIRM_EMAIL?.trim().toLowerCase(),
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--apply') {
      options.apply = true;
      continue;
    }

    const [key, inlineValue] = arg.split('=', 2);
    if (!['--email', '--expected-role', '--confirm-email'].includes(key)) {
      throw new Error(`Unknown option: ${arg}`);
    }
    const value = inlineValue ?? args[++index];
    if (!value || value.startsWith('--')) {
      throw new Error(`Missing value for ${key}.`);
    }

    if (key === '--email') options.email = value.trim().toLowerCase();
    if (key === '--confirm-email') options.confirmEmail = value.trim().toLowerCase();
    if (key === '--expected-role') {
      if (value !== 'user' && value !== 'admin') {
        throw new Error('--expected-role must be user or admin.');
      }
      options.expectedRole = value;
    }
  }
  return options;
}

function assertDevelopmentDatabase(apply: boolean): void {
  if (env.NODE_ENV !== 'development') {
    throw new Error('Super-admin bootstrap is restricted to NODE_ENV=development.');
  }

  const { hostname } = parseAndNormalizeMongoUri(env.MONGODB_URI);
  const isLoopback = hostname === 'localhost' || /^127(?:\.\d{1,3}){3}(?::\d+)?$/.test(hostname || '');
  if (
    apply &&
    !isLoopback &&
    process.env.ALLOW_NONLOCAL_SUPER_ADMIN_BOOTSTRAP !== 'true'
  ) {
    throw new Error(
      'Non-loopback role changes require ALLOW_NONLOCAL_SUPER_ADMIN_BOOTSTRAP=true explicitly.'
    );
  }
}

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  if (!options.email) {
    throw new Error('Set SUPER_ADMIN_EMAIL and run npm run admin:bootstrap. For applying, also set the explicit confirmation variables described in README.md.');
  }
  if (options.apply) {
    if (!options.expectedRole || options.confirmEmail !== options.email) {
      throw new Error('Applying requires an expected role and an exact matching confirmation email.');
    }
    if (process.env.ALLOW_SUPER_ADMIN_BOOTSTRAP !== 'true') {
      throw new Error('Set ALLOW_SUPER_ADMIN_BOOTSTRAP=true explicitly to apply this role change.');
    }
  }

  assertDevelopmentDatabase(options.apply);
  await connectDatabase();

  try {
    const user = await User.findOne({ email: options.email });
    if (!user) {
      throw new Error(`No existing account found for ${options.email}. No changes made.`);
    }

    console.log(`Account: ${user.name} <${user.email}>`);
    console.log(`Current role: ${user.role}; status: ${user.status}; email verified: ${user.emailVerified}`);

    if (!options.apply) {
      console.log('Dry run only. No changes made.');
      return;
    }
    if (!promotableRoles.includes(user.role) || user.role !== options.expectedRole) {
      throw new Error(`Expected current role ${options.expectedRole}, but found ${user.role}. No changes made.`);
    }
    if (user.status !== 'active' || !user.emailVerified) {
      throw new Error('Only active, email-verified accounts may be promoted. No changes made.');
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: user._id, email: user.email, role: options.expectedRole },
      { $set: { role: 'super_admin' } },
      { new: true, runValidators: true }
    );
    if (!updatedUser) {
      throw new Error('The account changed during bootstrap. No role was assigned.');
    }
    console.log(`Assigned super_admin to ${updatedUser.email}. Log out and back in to refresh the session.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(sanitizeMongoUri(message));
  process.exitCode = 1;
});
