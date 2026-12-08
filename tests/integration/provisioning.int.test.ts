import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS } from '@/server/services/tenancy';
import { makeBusiness, rawSql, sql } from '../fixtures';

const count = async (table: string, businessId: string) =>
  (
    await rawSql<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(table)} where business_id = ${businessId}`,
    )
  )[0]!.n;

describe('provisionBusiness', () => {
  it('copies the product defaults into the new business', async () => {
    const businessId = await makeBusiness();
    const grants = Object.values(DEFAULT_ROLE_PERMISSIONS).reduce((n, r) => n + Object.keys(r).length, 0);
    expect({
      roles: await count('roles', businessId),
      grants: await count('role_permissions', businessId),
      presets: await count('label_presets', businessId),
      types: await count('service_types', businessId),
      stages: await count('workflow_stages', businessId),
      transitions: await count('workflow_transitions', businessId),
    }).toEqual({ roles: 4, grants, presets: 2, types: 2, stages: 16, transitions: 32 });
  });

  it('gives each service type its label preset', async () => {
    const businessId = await makeBusiness();
    const rows = await rawSql(sql`
      select t.key, p.width_mm::float as width from service_types t
      join label_presets p on p.id = t.label_preset_id
      where t.business_id = ${businessId} order by t.key`);
    expect(rows).toEqual([
      { key: 'car', width: 100 },
      { key: 'electronics', width: 50 },
    ]);
  });

  it('produces workflows that pass the check script', () => {
    const output = execSync('pnpm exec tsx scripts/check-workflow.ts', { encoding: 'utf8' });
    expect(output).toContain('All workflows are sound.');
  }, 60_000);
});
