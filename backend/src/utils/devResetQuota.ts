import '../config/env';
import { connectDatabase, disconnectDatabase, sanitizeMongoUri } from '../config/database';
import {
  assertDevOnlyEnvironment,
  parseDevResetQuotaArgs,
  runDevResetQuota,
} from './devPlanTools';

async function main(): Promise<void> {
  assertDevOnlyEnvironment();
  const options = parseDevResetQuotaArgs(process.argv.slice(2));

  await connectDatabase();
  try {
    const result = await runDevResetQuota(options);

    console.log('');
    console.log('=== BreachRadar Dev Reset Quota ===');
    console.log(`Mode: ${result.dryRun ? 'DRY-RUN (no changes made)' : 'APPLIED'}`);
    console.log(`User: ${result.user.name} <${result.user.email}>`);
    console.log(`Month window: ${result.monthUtc} (from ${result.windowStartIso})`);
    console.log('Current month usage found:');
    console.log(`  - Searches:          ${result.countsBefore.searches}`);
    console.log(`  - Scans:             ${result.countsBefore.scans}`);
    console.log(`  - Reports:           ${result.countsBefore.reports}`);
    console.log(
      `  - API usage counters:${result.countsBefore.apiUsageRows} daily record(s) (${result.countsBefore.apiRequestsTotal} request(s))`
    );

    if (result.applied) {
      console.log('Reset completed:');
      console.log(`  - Search entries removed:   ${result.resetCounts.searches}`);
      console.log(`  - Scan entries removed:     ${result.resetCounts.scans}`);
      console.log(
        `  - Report entries removed:   ${result.resetCounts.reports} (storage files cleaned: ${result.cleanedReportFiles})`
      );
      console.log(
        `  - API usage rows cleared:   ${result.resetCounts.apiUsageRows} (${result.resetCounts.apiRequestsTotal} request(s))`
      );
    }

    console.log(`Audit logged: ${result.auditLogged ? 'yes' : 'no (dry-run)'}`);

    if (result.dryRun) {
      console.log('Dry-run complete. Re-run with --apply to reset this user\'s monthly counters.');
    }
  } finally {
    await disconnectDatabase();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(sanitizeMongoUri(message));
    process.exitCode = 1;
  });
}
