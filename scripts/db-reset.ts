/** Wipes the LOCAL database and applies all migrations. */
import './load-env';
import { execSync } from 'node:child_process';

const url = process.env.DIRECT_DATABASE_URL ?? '';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  process.stderr.write('db:reset only runs against a local database.\n');
  process.exit(1);
}
const run = (command: string) => execSync(command, { stdio: 'inherit' });
run('pnpm exec supabase db reset --local');
run('pnpm exec tsx scripts/migrate.ts');
