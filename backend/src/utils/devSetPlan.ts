import '../config/env';
import { connectDatabase, disconnectDatabase, sanitizeMongoUri } from '../config/database';
import {
  assertDevOnlyEnvironment,
  parseDevSetPlanArgs,
  runDevSetPlan,
} from './devPlanTools';

async function main(): Promise<void> {
  assertDevOnlyEnvironment();
  const options = parseDevSetPlanArgs(process.argv.slice(2));

  await connectDatabase();
  try {
    const result = await runDevSetPlan(options);

    console.log('');
    console.log('=== BreachRadar Dev Set Plan ===');
    console.log(`Mode: ${result.dryRun ? 'DRY-RUN (no changes made)' : 'APPLIED'}`);
    console.log(`User: ${result.user.name} <${result.user.email}>`);
    if (result.organization) {
      console.log(`Organization: ${result.organization.name} (${result.organization.id})`);
      if (result.organization.activeMemberCount > 1) {
        console.log(
          `Note: Organization has ${result.organization.activeMemberCount} active members sharing this subscription.`
        );
      }
    } else {
      console.log('Organization: none (would create personal organization & subscription on --apply)');
    }

    if (result.oldPlan) {
      console.log(`Old plan: ${result.oldPlan.name} (${result.oldPlan.slug}, status=${result.oldPlan.status})`);
    } else {
      console.log('Old plan: none');
    }

    console.log(`New plan: ${result.newPlan.name} (${result.newPlan.slug}, status=${result.newPlan.status})`);
    console.log('New limits:');
    console.log(`  - Searches / month: ${result.newPlan.limits.searches}`);
    console.log(`  - Watchlist size:   ${result.newPlan.limits.watchlistSize}`);
    console.log(`  - Domains:          ${result.newPlan.limits.domains}`);
    console.log(`  - Reports / month:  ${result.newPlan.limits.reports}`);
    console.log(
      `  - API keys:         ${result.newPlan.limits.apiKeys} (${result.newPlan.limits.apiDailyLimit}/day, ${result.newPlan.limits.apiRpmLimit} RPM)`
    );
    console.log(`  - Integrations:     ${result.newPlan.limits.integrations}`);
    console.log(`  - Team seats:       ${result.newPlan.limits.teamSeats}`);
    console.log(`Audit logged: ${result.auditLogged ? 'yes' : 'no (dry-run)'}`);

    if (result.dryRun) {
      console.log('Dry-run complete. Re-run with --apply to apply this plan switch.');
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
