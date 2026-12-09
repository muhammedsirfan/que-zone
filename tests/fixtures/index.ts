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
