import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withActor } from '@/server/db/with-actor';
import { getEnv } from '@/server/env';
import { accessToken, dbError, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { fillTables, uploadPhoto, userClient } from '../fixtures/data';

/** AT4: business A cannot read or write business B's data. */
const GLOBAL_TABLES = [
  'businesses',
  'permissions',
  'rate_limit_buckets',
  'business_types',
  'business_type_fields',
  'platform_audit_log',
  'plans',
  'plan_bands',
];

let a: TestUser;
let b: TestUser;
let bTicketId: string;
let tenantTables: string[];

beforeAll(async () => {
  a = await makeUser(await makeBusiness(), 'admin');
  b = await makeUser(await makeBusiness(), 'admin');
  bTicketId = (await fillTables(b.actor.businessId, b)).id;
  const rows = await rawSql<{ table_name: string }>(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`);
  tenantTables = rows.map((r) => r.table_name).filter((t) => !GLOBAL_TABLES.includes(t));
});

const ofB = (table: string) =>
  sql`select count(*)::int as n from ${sql.identifier(table)} where business_id = ${b.actor.businessId}`;

async function canUpdate(table: string): Promise<boolean> {
  const rows = await rawSql(sql`
    select 1 from information_schema.column_privileges
    where table_schema = 'public' and table_name = ${table}
      and grantee = 'authenticated' and privilege_type = 'UPDATE' limit 1`);
  return rows.length > 0;
}

describe('AT4: tenant isolation on every table', () => {
  it('has data of business B in every tenant table, visible to B (so the checks below mean something)', async () => {
    expect(tenantTables.length).toBeGreaterThan(20);
    for (const table of tenantTables) {
      const rows = await withActor(b.actor, async (tx) => [...(await tx.execute(ofB(table)))]);
      expect(Number(rows[0]!.n), `${table}: add a row for it in fixtures/data.ts`).toBeGreaterThan(0);
    }
  });

  it('A reads none of it', async () => {
    for (const table of tenantTables) {
      const rows = await withActor(a.actor, async (tx) => [...(await tx.execute(ofB(table)))]);
      expect(rows[0]!.n, table).toBe(0);
    }
  });

  it('A changes none of it', async () => {
    for (const table of tenantTables) {
      // A few tables may update only some columns; other tables get a no-op assignment.
      const updatable: Record<string, string> = {
        ticket_photos: 'deleted_at',
        ticket_items: 'deleted_at',
        callback_requests: 'status',
        staff_alert_seen: 'seen_at',
      };
      const column = sql.identifier(updatable[table] ?? 'business_id');
      const update = () =>
        withActor(a.actor, async (tx) => [
          ...(await tx.execute(
            sql`update ${sql.identifier(table)} set ${column} = ${column}
                where business_id = ${b.actor.businessId} returning 1`,
          )),
        ]);
      if (await canUpdate(table)) expect(await update(), table).toEqual([]);
      else expect(await dbError(update()), table).toMatch(/permission denied/);
    }
  });

  it('A cannot insert rows into B', async () => {
    for (const table of tenantTables) {
      const [row] = await rawSql<{ row: Record<string, unknown> }>(
        sql`select to_jsonb(t) as row from ${sql.identifier(table)} t where business_id = ${b.actor.businessId} limit 1`,
      );
      const copy = { ...row!.row, ...('id' in row!.row ? { id: randomUUID() } : {}) };
      const message = await dbError(
        withActor(a.actor, (tx) =>
          tx.execute(
            sql`insert into ${sql.identifier(table)}
                select * from jsonb_populate_record(null::${sql.identifier(table)}, ${JSON.stringify(copy)}::jsonb)`,
          ),
        ),
      );
      expect(message, table).toMatch(/row-level security|permission denied/);
    }
  });

  it('the businesses table shows A only itself', async () => {
    const rows = await withActor(a.actor, async (tx) => [
      ...(await tx.execute(sql`select id from businesses`)),
    ]);
    expect(rows).toEqual([{ id: a.actor.businessId }]);
  });

  it('no table is reachable through the Data API', async () => {
    const env = getEnv();
    const token = await accessToken(a);
    for (const table of [...tenantTables, ...GLOBAL_TABLES]) {
      const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=*`, {
        headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      });
      expect(response.ok, `${table} → ${response.status}`).toBe(false);
    }
  });

  it('A cannot list or download B photos in storage', async () => {
    const folder = `${b.actor.businessId}/${bTicketId}`;
    const path = `${folder}/${randomUUID()}.jpg`;
    await uploadPhoto(path);

    const own = await (await userClient(b)).storage.from('ticket-photos').download(path);
    expect(own.error).toBeNull();

    const other = (await userClient(a)).storage.from('ticket-photos');
    expect((await other.download(path)).error).not.toBeNull();
    expect((await other.list(folder)).data ?? []).toEqual([]);
    expect((await other.createSignedUrl(path, 60)).error).not.toBeNull();
  });
});
