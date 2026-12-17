import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Runs once before all test files: `prisma migrate reset --force` (which also seeds) on the test DB. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is required to run the tests');

  // migrate reset wipes the database. Refuse to touch anything that is not a test database.
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to reset "${dbName}": the test database name must end in _test`);
  }

  // Opt-out for environments that prepare the database themselves (migrate deploy + db seed),
  // e.g. an AI agent shell where Prisma refuses `migrate reset`. Normal runs always reset.
  if (process.env.TEST_DB_SKIP_RESET === '1') return;

  execFileSync('npx', ['prisma', 'migrate', 'reset', '--force'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
