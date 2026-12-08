import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { memberRoles, memberships, roles } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { getEnv } from '@/server/env';
import { loadSession, markPasswordChanged } from '@/server/services/users';
import { PERMISSIONS } from '@/shared/permissions/keys';
import { accessToken, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

const GLOBAL_TABLES = ['businesses', 'permissions', 'rate_limit_buckets'];

/** Drizzle wraps database errors; the Postgres message is on `cause`. */
async function dbError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const e = error as Error & { cause?: Error };
    return e.cause?.message ?? e.message;
  }
  throw new Error('expected the statement to be rejected');
}

let a: { businessId: string; admin: TestUser; technician: TestUser };
let b: { businessId: string; admin: TestUser };

beforeAll(async () => {
  const [aId, bId] = [await makeBusiness(), await makeBusiness()];
  a = { businessId: aId, admin: await makeUser(aId, 'admin'), technician: await makeUser(aId, 'technician') };
  b = { businessId: bId, admin: await makeUser(bId, 'admin') };
});

describe('database hardening', () => {
  it('the privileged role bypasses RLS (required because RLS is FORCEd)', async () => {
    const [row] = await rawSql<{ rolbypassrls: boolean }>(
      sql`select rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(row?.rolbypassrls).toBe(true);
  });

  it('every public table has RLS enabled and forced, and business_id unless global', async () => {
    const tables = await rawSql<{ name: string; enabled: boolean; forced: boolean; tenant: boolean }>(sql`
      select c.relname as name, c.relrowsecurity as enabled, c.relforcerowsecurity as forced,
        exists (select 1 from pg_attribute att
                where att.attrelid = c.oid and att.attname = 'business_id' and not att.attisdropped) as tenant
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`);
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table, table.name).toMatchObject({ enabled: true, forced: true });
      if (!GLOBAL_TABLES.includes(table.name)) expect(table.tenant, table.name).toBe(true);
    }
  });

  it('anon has no table privileges and authenticated cannot delete or truncate', async () => {
    const grants = await rawSql(sql`
      select grantee, table_name, privilege_type from information_schema.role_table_grants
      where table_schema = 'public'
        and (grantee = 'anon' or (grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')))`);
    expect(grants).toEqual([]);
  });

  it('the permission catalog matches the code', async () => {
    const rows = await rawSql<{ key: string; scopes: string }>(
      sql`select key, array_to_string(allowed_scopes, ',') as scopes from permissions order by key`,
    );
    const expected = PERMISSIONS.map((p) => ({ key: p.key, scopes: p.scopes.join(',') })).sort((x, y) =>
      x.key < y.key ? -1 : 1,
    );
    expect(rows.sort((x, y) => (x.key < y.key ? -1 : 1))).toEqual(expected);
  });

  it('default grants only use scopes the catalog allows', async () => {
    const bad = await rawSql(sql`
      select rp.permission_key from role_permissions rp join permissions p on p.key = rp.permission_key
      where not rp.scope = any (p.allowed_scopes)`);
    expect(bad).toEqual([]);
  });

  it('app tables are not exposed through the Data API', async () => {
    const env = getEnv();
    const token = await accessToken(a.admin);
    for (const table of ['roles', 'memberships', 'businesses']) {
      const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=*`, {
        headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
      });
      expect(response.ok, `${table} → ${response.status}`).toBe(false);
    }
  });
});

describe('tenant isolation', () => {
  it('reads only the own business', async () => {
    const seen = await withActor(a.admin.actor, async (tx) => ({
      roles: await tx.select().from(roles),
      members: await tx.select().from(memberships),
    }));
    expect(seen.roles).toHaveLength(4);
    expect(new Set(seen.roles.map((r) => r.businessId))).toEqual(new Set([a.businessId]));
    expect(new Set(seen.members.map((m) => m.businessId))).toEqual(new Set([a.businessId]));
  });

  it('sees nothing when claiming another business', async () => {
    const spoofed = { ...a.admin.actor, businessId: b.businessId };
    const rows = await withActor(spoofed, (tx) => tx.select().from(roles));
    expect(rows).toEqual([]);
  });

  it('cannot update or insert rows of another business', async () => {
    const updated = await withActor(a.admin.actor, (tx) =>
      tx.update(roles).set({ name: 'hacked' }).where(eq(roles.businessId, b.businessId)).returning(),
    );
    expect(updated).toEqual([]);

    const message = await dbError(
      withActor(a.admin.actor, (tx) =>
        tx.insert(roles).values({ businessId: b.businessId, key: 'x', name: 'x' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it('cannot link a member to a role of another business', async () => {
    const [own] = await rawSql<{ id: string }>(
      sql`select id from memberships where user_id = ${a.admin.userId}`,
    );
    const [foreign] = await rawSql<{ id: string }>(
      sql`select id from roles where business_id = ${b.businessId} and key = 'admin'`,
    );
    const message = await dbError(
      withActor(a.admin.actor, (tx) =>
        tx
          .insert(memberRoles)
          .values({ businessId: a.businessId, membershipId: own!.id, roleId: foreign!.id }),
      ),
    );
    expect(message).toMatch(/member_roles_role_same_business/);
  });

  it('refuses role management without user.manage', async () => {
    const message = await dbError(
      withActor(a.technician.actor, (tx) =>
        tx.insert(roles).values({ businessId: a.businessId, key: 'x', name: 'x' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });
});

describe('sessions', () => {
  it('a deactivated member gets no session', async () => {
    const user = await makeUser(a.businessId, 'reception');
    await rawSql(sql`update memberships set is_active = false where user_id = ${user.userId}`);
    expect(await loadSession(user.userId, 'r')).toBeNull();
  });

  it('a user clears only their own temporary-password flag', async () => {
    const first = await makeUser(a.businessId, 'reception', { mustChangePassword: true });
    const second = await makeUser(a.businessId, 'reception', { mustChangePassword: true });
    await markPasswordChanged(first.actor);
    expect((await loadSession(first.userId, 'r'))?.member.mustChangePassword).toBe(false);
    expect((await loadSession(second.userId, 'r'))?.member.mustChangePassword).toBe(true);
  });
});
