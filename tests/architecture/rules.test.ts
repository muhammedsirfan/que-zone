import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '@/server/db/schema';

const root = path.resolve(__dirname, '../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)).replaceAll('\\', '/'));
}

const code = [...sourceFiles('src'), ...sourceFiles('scripts')].filter((f) => !f.endsWith('.test.ts'));

/** Files that mention `pattern` but are not under one of the allowed prefixes. */
function offenders(pattern: RegExp, allowed: string[]): string[] {
  return code.filter(
    (file) =>
      !allowed.some((a) => file.startsWith(a)) && pattern.test(readFileSync(path.join(root, file), 'utf8')),
  );
}

describe('architecture rules', () => {
  it('only the two DB helpers import the privileged client', () => {
    expect(
      offenders(/from\s+['"](@\/server\/db\/client|\.\/client)['"]/, [
        'src/server/db/with-actor.ts',
        'src/server/db/system.ts',
      ]),
    ).toEqual([]);
  });

  it('withSystem is imported only where PLAN D4 allows', () => {
    expect(
      offenders(/from\s+['"][^'"]*db\/system['"]/, [
        'src/server/services/qr/',
        'src/server/services/tenancy/',
        'src/server/services/notifications/',
        'src/server/services/alerts/',
        'src/server/services/ratelimit/',
        'src/server/services/tracking/',
        'src/server/services/events/',
        'src/server/services/billing/',
        'src/server/services/platform/',
        'src/server/services/voice/',
        'scripts/',
      ]),
    ).toEqual([]);
  });

  it('the customer scope is used only by the tracking service', () => {
    expect(
      offenders(/withCustomerScope/, ['src/server/db/with-actor.ts', 'src/server/services/tracking/']),
    ).toEqual([]);
  });

  it('role keys are not inspected outside the permission and workflow code', () => {
    expect(
      offenders(/\broleKeys\b/, [
        'src/server/services/permissions/',
        'src/server/services/users/',
        'src/server/services/workflow/',
        'src/server/auth/',
      ]),
    ).toEqual([]);
  });

  it('the dev server does not print server action arguments (personal data)', () => {
    expect(readFileSync(path.join(root, 'next.config.ts'), 'utf8')).toContain('serverFunctions: false');
  });

  it('the dev server does not print searches, which can hold a phone number', () => {
    const config = readFileSync(path.join(root, 'next.config.ts'), 'utf8');
    expect(config).toContain('incomingRequests: { ignore: [/[?&]q=/] }');
  });

  it('only the workflow engine updates stage, hold, resolution and closing (PLAN D9)', () => {
    // Inserts are allowed (a new ticket gets its initial stage); updates go through `.set({ ... })`.
    const engineColumn =
      /\.set\(\s*\{[^}]*\b(stageId|onHold|holdReason|holdNote|holdSince|resolution|closedAt)\b/;
    expect(offenders(engineColumn, ['src/server/services/workflow/'])).toEqual([]);
    expect(offenders(/qz\.engine/, ['src/server/services/workflow/'])).toEqual([]);
  });

  it('nothing logs through console', () => {
    expect(offenders(/\bconsole\./, [])).toEqual([]);
  });

  it('every service module has a public index and a README', () => {
    const services = path.join(root, 'src/server/services');
    for (const name of readdirSync(services)) {
      expect(existsSync(path.join(services, name, 'index.ts')), `${name}/index.ts`).toBe(true);
      expect(existsSync(path.join(services, name, 'README.md')), `${name}/README.md`).toBe(true);
    }
  });

  it('every table has business_id unless it is global (PLAN D6)', () => {
    const global = [
      'businesses',
      'permissions',
      'rate_limit_buckets',
      'business_types',
      'business_type_fields',
      'platform_audit_log',
      'plans',
      'plan_bands',
    ];
    const tables = Object.values(schema).filter((v) => v instanceof PgTable) as PgTable[];
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      const { name, columns } = getTableConfig(table);
      if (global.includes(name)) continue;
      expect(
        columns.map((c) => c.name),
        name,
      ).toContain('business_id');
    }
  });
});
