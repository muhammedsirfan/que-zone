import { cookies } from 'next/headers';
import { MobileNav } from './mobile-nav';
import { FOLD_COOKIE, type NavModel } from './nav-model';
import { DesktopFrame, type ShellBrand, type ShellUser } from './sidebar';

/**
 * The frame around every staff and platform page: the grouped sidebar on a computer, a top bar and a
 * bottom bar on a phone. `tools` holds things mounted once for the whole app (the command bar).
 */
export async function AppShell({
  model,
  brand,
  user,
  signOut,
  tools,
  banner,
  bell,
  children,
}: {
  model: NavModel;
  brand: ShellBrand;
  user: ShellUser;
  signOut: () => Promise<void>;
  tools?: React.ReactNode;
  banner?: React.ReactNode;
  /** The notification bell, in the top bar on a computer and on a phone. */
  bell?: React.ReactNode;
  children: React.ReactNode;
}) {
  const folded = (await cookies()).get(FOLD_COOKIE)?.value === 'folded';
  return (
    <div className="flex flex-1 flex-col print:block">
      <MobileNav model={model} brand={brand} user={user} searchable={!!tools} signOut={signOut} bell={bell} />
      {tools}
      <DesktopFrame
        model={model}
        brand={brand}
        user={user}
        initialFolded={folded}
        searchable={!!tools}
        signOut={signOut}
        bell={bell}
      >
        {/* The bottom padding keeps content clear of the phone's bottom bar. */}
        <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-6 lg:pb-10 print:p-0">
          <div className="mx-auto w-full max-w-[1600px]">
            {banner}
            {children}
          </div>
        </main>
      </DesktopFrame>
    </div>
  );
}
