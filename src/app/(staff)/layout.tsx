import { AppHeader } from '@/components/app/app-header';
import { requireSession } from '@/server/auth/actor';
import { getBusiness } from '@/server/services/tenancy';
import { signOut } from '../(public)/login/actions';

export default async function StaffLayout({ children }: LayoutProps<'/'>) {
  const { actor } = await requireSession();
  const business = await getBusiness(actor);
  return (
    <>
      <AppHeader
        subject={{ userId: actor.userId, permissions: actor.permissions }}
        businessName={business.name}
        signOut={signOut}
      />
      {/* The bottom padding keeps content clear of the phone tab bar. */}
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-24 sm:pb-8">{children}</main>
    </>
  );
}
