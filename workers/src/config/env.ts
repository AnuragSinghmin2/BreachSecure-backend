import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import {
  WorkerEnv,
  validateWorkerEnv as validateSharedWorkerEnv,
  getWorkerEnv as getSharedWorkerEnv,
  REQUIRED_WORKER_ENV_VARS,
} from '@breachradar/shared';

const candidatePaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '../backend/.env'),
  path.resolve(__dirname, '../../../backend/.env'),
  path.resolve(__dirname, '../../.env'),
];

export let loadedEnvPath: string | null = null;

for (const envPath of candidatePaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    loadedEnvPath = envPath;
    break;
  }
}

export { WorkerEnv, REQUIRED_WORKER_ENV_VARS };

export function getWorkerEnv(customEnv?: NodeJS.ProcessEnv): WorkerEnv {
  return getSharedWorkerEnv(customEnv || process.env);
}

export const workerEnv = getWorkerEnv();

export function validateWorkerEnv(customEnv?: NodeJS.ProcessEnv): {
  valid: boolean;
  missing: string[];
} {
  return validateSharedWorkerEnv(customEnv || process.env);
}

export function assertWorkerEnvOrExit(): void {
  const result = validateWorkerEnv();
  if (!result.valid) {
    console.error(
      `[Worker Fatal Error] Missing required environment variables:\n  - ${result.missing.join('\n  - ')}\nWorker process exiting (status 1).`
    );
    process.exit(1);
  }
}
