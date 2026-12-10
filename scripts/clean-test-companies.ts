/**
 * Removes the companies that tests create (slug `t-…`, name "Test t-…") and screenshot scripts create
 * (name "Shot Co …") from the LOCAL database, with everything that belongs to them: rows in every table
 * that points at `businesses`, their stored files' rows, and the sign-ins of people who worked only for them.
 * Seeded and hand-made companies are kept. Also removes the business types the tests make (key `bikes_…` or description
 * "Bicycle repair", see tests/integration/business-types.int.test.ts) once no company uses them.
 */
import './load-env';
import postgres from 'postgres';

const url = process.env.DIRECT_DATABASE_URL ?? '';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
  process.stderr.write('db:clean-tests only runs against a local database.\n');
  process.exit(1);
}

/** The business types tests make, once no company points at them. */
async function removeTestTypes(tx: postgres.TransactionSql): Promise<number> {
  await tx`create temp table doomed_types on commit drop as
    select id from business_types t
    where (t.description = 'Bicycle repair' or t.key ~ '^bikes_[0-9a-f]{6}$')
      and not exists (select 1 from businesses b where b.business_type_id = t.id)`;
  await tx`delete from business_type_fields where business_type_id in (select id from doomed_types)`;
  const types = await tx`delete from business_types where id in (select id from doomed_types)`;
  return types.count;
}

async function main() {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const removed = await sql.begin(async (tx) => {
      await tx`create temp table doomed on commit drop as select id from businesses
        where slug like 't-%' or slug like 'test-t-%' or name like 'Shot Co %'`;
      const [row] = await tx<{ count: number }[]>`select count(*)::int as count from doomed`;
      const count = row?.count ?? 0;
      if (count === 0) return { companies: 0, users: 0, types: await removeTestTypes(tx) };

      // People whose only memberships are in test companies.
      await tx`
      create temp table doomed_users on commit drop as
      select distinct m.user_id as id from memberships m
      where m.business_id in (select id from doomed)
        and not exists (
          select 1 from memberships other
          where other.user_id = m.user_id and other.business_id not in (select id from doomed)
        )`;

      // History, audit and stage records refuse deletes by design (append-only triggers), and tenant
      // tables point at each other. Replica mode skips both for this one transaction.
      await tx`set local session_replication_role = replica`;
      const tables = await tx<{ table: string; column: string }[]>`
      select c.conrelid::regclass::text as table, a.attname as column
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.confrelid = 'public.businesses'::regclass`;
      for (const { table, column } of tables) {
        await tx.unsafe(`delete from ${table} where ${column} in (select id from doomed)`);
      }
      await tx`delete from storage.objects where split_part(name, '/', 1) in (select id::text from doomed)`;
      await tx`delete from businesses where id in (select id from doomed)`;

      // Sign-ins are removed with the normal rules on, so their sessions and identities go too.
      await tx`set local session_replication_role = origin`;
      const users = await tx`delete from auth.users where id in (select id from doomed_users)`;
      // The metering tests' plan (tests/fixtures meteredPlanId), once no company uses it.
      await tx`delete from plan_bands where plan_id in (select id from plans where key = 'test_metered')
        and not exists (select 1 from subscriptions s join plans p on p.id = s.plan_id where p.key = 'test_metered')`;
      await tx`delete from plans where key = 'test_metered' and not exists (select 1 from plan_bands b where b.plan_id = plans.id)`;
      return { companies: count, users: users.count, types: await removeTestTypes(tx) };
    });
    process.stdout.write(
      `Removed ${removed.companies} test companies, ${removed.users} test sign-ins and ${removed.types} test business types.\n`,
    );
  } finally {
    await sql.end();
  }
}

void main();
