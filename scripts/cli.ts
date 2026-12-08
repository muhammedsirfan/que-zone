/** Shared helpers for the command line scripts. */
import { parseArgs } from 'node:util';
import { closeDb } from '@/server/db/system';

export function args<const T extends string>(names: readonly T[]): Partial<Record<T, string>> {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: Object.fromEntries(names.map((n) => [n, { type: 'string' as const }])),
  });
  return values as Partial<Record<T, string>>;
}

export function run(main: () => Promise<void>): void {
  main()
    .catch((error: unknown) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
