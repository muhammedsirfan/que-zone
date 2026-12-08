import { AppHeader } from '@/components/app/app-header';
import { requireSession } from '@/server/auth/actor';
import { signOut } from '../(public)/login/actions';

export default async function StaffLayout({ children }: LayoutProps<'/'>) {
  const { actor } = await requireSession();
  return (
    <>
      <AppHeader subject={{ userId: actor.userId, permissions: actor.permissions }} signOut={signOut} />
      <main className="mx-auto w-full max-w-5xl flex-1 p-4">{children}</main>
    </>
  );
}
