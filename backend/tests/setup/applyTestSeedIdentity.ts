import fs from 'node:fs';
import path from 'node:path';
import { parse as parseDotenv } from 'dotenv';

const TEST_SEED_KEYS = [
  'SEED_ADMIN_NAME',
  'SEED_ADMIN_EMAIL',
  'SEED_ADMIN_PASSWORD',
  'SEED_REVIEWER_NAME',
  'SEED_REVIEWER_EMAIL',
  'SEED_REVIEWER_PASSWORD',
  'SEED_APPLICANT_NAME',
  'SEED_APPLICANT_EMAIL',
  'SEED_APPLICANT_PASSWORD',
] as const;

/**
 * PrismaClient loads backend/.env and can leak development seed identities
 * into the test process. Isolated Jest runs must keep `.env.test` credentials.
 */
export function applyTestSeedIdentity(backendRoot: string): void {
  const envTestPath = path.join(backendRoot, '.env.test');
  if (!fs.existsSync(envTestPath)) {
    return;
  }

  const parsed = parseDotenv(fs.readFileSync(envTestPath));
  for (const key of TEST_SEED_KEYS) {
    const value = parsed[key];
    if (value) {
      process.env[key] = value;
    }
  }
}
