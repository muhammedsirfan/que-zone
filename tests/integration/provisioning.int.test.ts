import { execSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, getBusiness } from '@/server/services/tenancy';
import { DEFAULT_VOCABULARY } from '@/shared/domain/vocabulary';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';

const count = async (table: string, businessId: string) =>
  (
    await rawSql<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(table)} where business_id = ${businessId}`,
    )
  )[0]!.n;

const TEMPLATE_EXPECTED = {
  electronics: { types: 1, fields: 2, technician: 'technician', item: 'device' },
  vehicles: { types: 1, fields: 3, technician: 'mechanic', item: 'vehicle' },
  appliances: { types: 1, fields: 3, technician: 'engineer', item: 'appliance' },
  other: { types: 1, fields: 0, technician: 'technician', item: 'item' },
} as const;

describe('provisionBusiness with a template', () => {
  it.each(Object.entries(TEMPLATE_EXPECTED))(
    '%s copies its types, fields and words',
    async (key, expected) => {
      const businessId = await makeBusiness(key as keyof typeof TEMPLATE_EXPECTED);
      expect({
        types: await count('service_types', businessId),
        stages: await count('workflow_stages', businessId),
        transitions: await count('workflow_transitions', businessId),
        presets: await count('label_presets', businessId),
        fields: await count('custom_field_definitions', businessId),
      }).toEqual({ types: expected.types, stages: 8, transitions: 16, presets: 1, fields: expected.fields });
      const admin = await makeUser(businessId, 'admin');
      const { settings } = await getBusiness(admin.actor);
      expect(settings.vocabulary.technician.one).toBe(expected.technician);
      expect(settings.vocabulary.item.one).toBe(expected.item);
    },
  );

  it('keeps today’s behaviour without a template', async () => {
    const businessId = await makeBusiness();
    expect(await count('custom_field_definitions', businessId)).toBe(0);
    const admin = await makeUser(businessId, 'admin');
    expect((await getBusiness(admin.actor)).settings.vocabulary).toEqual(DEFAULT_VOCABULARY);
  });

  it('gives every template workflow a clean check', () => {
    const output = execSync('pnpm exec tsx scripts/check-workflow.ts', { encoding: 'utf8' });
    expect(output).toContain('All workflows are sound.');
  }, 60_000);
});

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
