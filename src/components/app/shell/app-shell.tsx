import { cookies } from 'next/headers';
import { MobileNav } from './mobile-nav';
import { FOLD_COOKIE, type NavModel } from './nav-model';
import { DesktopSidebar, type ShellBrand, type ShellUser } from './sidebar';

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
  children,
}: {
  model: NavModel;
  brand: ShellBrand;
  user: ShellUser;
  signOut: () => Promise<void>;
  tools?: React.ReactNode;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const folded = (await cookies()).get(FOLD_COOKIE)?.value === 'folded';
  return (
    <div className="flex flex-1 flex-col lg:flex-row print:block">
      <DesktopSidebar
        model={model}
        brand={brand}
        user={user}
        initialFolded={folded}
        searchable={!!tools}
        signOut={signOut}
      />
      <MobileNav model={model} brand={brand} user={user} searchable={!!tools} signOut={signOut} />
      {tools}
      {/* The bottom padding keeps content clear of the phone's bottom bar. */}
      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12 print:p-0">
        <div className="mx-auto w-full max-w-[1600px]">
          {banner}
          {children}
        </div>
      </main>
    </div>
  );
}
