import 'server-only';
import { randomUUID } from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { ActorContext } from '@/server/services/permissions';
import { loadSession, type Session } from '@/server/services/users';
import { createSupabaseServerClient } from './supabase';

type Resolved = { signedIn: boolean; session: Session | null; email: string | null };

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * The staff phone app (S1) sends `Authorization: Bearer <access token>` instead of the session cookie, and
 * `X-Business-Id` for the company it picked. A token decides alone: the cookie is not read then. A company
 * that is not the user's own gives no session.
 */
const resolve = cache(async (): Promise<Resolved> => {
  const supabase = await createSupabaseServerClient();
  const request = await headers();
  const token = BEARER.exec(request.get('authorization') ?? '')?.[1];
  const {
    data: { user },
  } = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();
  if (!user) return { signedIn: false, session: null, email: null };
  const session = await loadSession(user.id, randomUUID());
  const picked = token ? request.get('x-business-id') : null;
  if (session && picked && picked !== session.actor.businessId) {
    return { signedIn: true, session: null, email: null };
  }
  return { signedIn: true, session, email: user.email ?? null };
});

/** For pages and actions that require a signed-in staff member. */
export async function requireSession(options: { allowPendingPassword?: boolean } = {}): Promise<Session> {
  const { signedIn, session } = await resolve();
  if (!session) redirect(signedIn ? '/login?error=no_access' : '/login');
  if (session.member.mustChangePassword && !options.allowPendingPassword) redirect('/account/password');
  return session;
}

export async function getActorContext(): Promise<ActorContext> {
  return (await requireSession()).actor;
}

/** Never redirects: true when anyone is signed in (the home page picks between the front page and the app). */
export async function isSignedIn(): Promise<boolean> {
  return (await resolve()).signedIn;
}

/** Never redirects: for public pages and API routes. */
export async function tryGetActorContext(): Promise<ActorContext | null> {
  return (await tryGetSession())?.actor ?? null;
}

/** Never redirects: the session with the sign-in email, for `GET /api/v1/me`. */
export async function tryGetSession(): Promise<(Session & { email: string | null }) | null> {
  const { session, email } = await resolve();
  if (!session || session.member.mustChangePassword) return null;
  return { ...session, email };
}
