import 'server-only';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { ActorContext } from '@/server/services/permissions';
import { loadSession, type Session } from '@/server/services/users';
import { createSupabaseServerClient } from './supabase';

type Resolved = { signedIn: boolean; session: Session | null };

const resolve = cache(async (): Promise<Resolved> => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { signedIn: false, session: null };
  return { signedIn: true, session: await loadSession(user.id, randomUUID()) };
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
  const { session } = await resolve();
  if (!session || session.member.mustChangePassword) return null;
  return session.actor;
}
