import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sql, type SQL } from 'drizzle-orm';
import type { TemplateKey } from '@/shared/domain/enums';
import { withSystem } from '@/server/db/system';
import { getEnv } from '@/server/env';
import { provisionBusiness, type DefaultRoleKey } from '@/server/services/tenancy';
import { createAuthUser, insertMembership, loadSession } from '@/server/services/users';
import type { ActorContext } from '@/server/services/permissions';

/** Every test creates its own business, so tests never share data and nothing needs truncating. */
export async function makeBusiness(template?: TemplateKey): Promise<string> {
  const slug = `t-${randomUUID().slice(0, 12)}`;
  const { businessId } = await provisionBusiness({ name: `Test ${slug}`, slug, template });
  return businessId;
}

export interface TestUser {
  userId: string;
  email: string;
  password: string;
  actor: ActorContext;
}

export async function makeUser(
  businessId: string,
  roleKey: DefaultRoleKey,
  options: { mustChangePassword?: boolean } = {},
): Promise<TestUser> {
  const email = `${roleKey}-${randomUUID().slice(0, 12)}@example.test`;
  const password = randomBytes(12).toString('base64url');
  const userId = await createAuthUser(email, password);
  await withSystem((tx) =>
    insertMembership(tx, {
      businessId,
      userId,
      email,
      displayName: `Test ${roleKey}`,
      roleKey,
      mustChangePassword: options.mustChangePassword ?? false,
    }),
  );
  const session = await loadSession(userId, randomUUID());
  if (!session) throw new Error('fixture user has no session');
  return { userId, email, password, actor: session.actor };
}

export async function accessToken(user: TestUser): Promise<string> {
  const env = getEnv();
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword(user);
  if (error || !data.session) throw new Error(`sign-in failed: ${error?.code}`);
  return data.session.access_token;
}

/** Privileged query, for arranging and asserting only. */
export function rawSql<T extends Record<string, unknown>>(query: SQL): Promise<T[]> {
  return withSystem(async (tx) => [...(await tx.execute(query))] as T[]);
}

export { sql };

/** Drizzle wraps database errors; the Postgres message is on `cause`. */
export async function dbError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const e = error as Error & { cause?: Error };
    return e.cause?.message ?? e.message;
  }
  throw new Error('expected the statement to be rejected');
}

/**
 * A plan with voice, chat and exports but nothing included, so every minute and chat is charged (M34).
 * Tests that check metering use it; the product plans include monthly use. Global, made once;
 * `pnpm db:clean-tests` removes it.
 */
export async function meteredPlanId(): Promise<string> {
  await rawSql(sql`
    insert into plans (key, name, description, features, voice_billing_modes, position, is_active)
    values ('test_metered', 'Test (metered)', 'Test plan: nothing included.',
      '{"chat": true, "voice": true, "phone": true, "reportsExport": true}', '{prepaid,usage}', 99, true)
    on conflict (key) do update set features = excluded.features`);
  await rawSql(sql`
    insert into plan_bands (plan_id, min_staff, max_staff, monthly_price_minor)
    select p.id, b.min_staff, b.max_staff, b.price from plans p,
      (values (1, 5, 49900), (6, 15, 79900)) as b(min_staff, max_staff, price)
    where p.key = 'test_metered' and not exists (select 1 from plan_bands x where x.plan_id = p.id)`);
  const [row] = await rawSql<{ id: string }>(sql`select id from plans where key = 'test_metered'`);
  return row!.id;
}
