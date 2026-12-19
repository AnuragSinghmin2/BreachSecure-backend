import { connectDatabase, disconnectDatabase } from '../config/database';
import { breachCatalogService } from '../services/breachCatalog.service';
import { logger } from './logger';

export interface CatalogSyncCliResult {
  exitCode: number;
  status: string;
  total: number;
}

/**
 * Runs one full dual-source catalog sync from the command line without authentication.
 * Prints per-source counts (fetched, inserted, updated, merged, failed) and exits with
 * a non-zero exit code if both sources fail.
 */
export async function runCatalogSyncCli(): Promise<CatalogSyncCliResult> {
  const res = await breachCatalogService.syncCatalog(true);
  const status = res.status || 'failed';
  const xon = res.sources?.xposedornot;
  const hibp = res.sources?.haveibeenpwned;

  console.log('\n=== BreachCatalog Dual-Source Sync Summary ===');
  console.log(`Overall Status: ${status.toUpperCase()} | Total in DB: ${res.total}`);
  console.log(
    `[XposedOrNot]       status=${xon?.status || 'unknown'} fetched=${xon?.fetched ?? 0} inserted=${xon?.inserted ?? 0} updated=${xon?.updated ?? 0} merged=${xon?.merged ?? 0} failed=${xon?.failed ?? 0}${
      xon?.error ? ` error="${xon.error}"` : ''
    }`
  );
  console.log(
    `[HaveIBeenPwned]    status=${hibp?.status || 'unknown'} fetched=${hibp?.fetched ?? 0} inserted=${hibp?.inserted ?? 0} updated=${hibp?.updated ?? 0} merged=${hibp?.merged ?? 0} failed=${hibp?.failed ?? 0} retiredExcluded=${hibp?.retiredExcluded ?? 0}${
      hibp?.error ? ` error="${hibp.error}"` : ''
    }`
  );

  const bothFailed =
    status === 'failed' ||
    ((xon?.status === 'failed' || !xon) &&
      (hibp?.status === 'failed' || hibp?.status === 'not_configured' || !hibp));

  return {
    exitCode: bothFailed ? 1 : 0,
    status,
    total: res.total,
  };
}

async function main(): Promise<void> {
  await connectDatabase();
  let code = 0;
  try {
    const out = await runCatalogSyncCli();
    code = out.exitCode;
  } finally {
    await disconnectDatabase();
  }
  process.exit(code);
}

if (require.main === module) {
  main().catch((err) => {
    logger.error(`[CatalogSyncCLI] Fatal error: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });
}
