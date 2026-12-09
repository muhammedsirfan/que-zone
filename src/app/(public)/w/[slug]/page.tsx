import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getPublicBrandingBySlug } from '@/server/services/tenancy';
import { fmt, STRINGS } from '@/shared/strings/en';
import { LoginForm } from '../../login/login-form';

export async function generateMetadata({ params }: PageProps<'/w/[slug]'>): Promise<Metadata> {
  const brand = await getPublicBrandingBySlug((await params).slug);
  if (!brand) return {};
  return {
    title: fmt(STRINGS.auth.brandedTitle, { business: brand.name }),
    ...(brand.logoUrl ? { icons: { icon: brand.logoUrl } } : {}),
  };
}

/** A company's own sign-in page: its name, logo and colour, then the normal sign-in. */
export default async function BrandedLoginPage({ params }: PageProps<'/w/[slug]'>) {
  const brand = await getPublicBrandingBySlug((await params).slug);
  if (!brand) notFound();
  // `getPublicBrandingBySlug` returns a checked #rrggbb colour only.
  const style = { '--brand-primary': brand.color } as React.CSSProperties;
  return (
    <main style={style} className="flex flex-1 items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          {brand.logoUrl ? (
            <Image
              src={brand.logoUrl}
              alt=""
              width={96}
              height={96}
              unoptimized
              className="size-20 rounded-2xl object-contain"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-16 items-center justify-center rounded-2xl bg-primary text-2xl font-semibold text-primary-foreground shadow-md"
            >
              {brand.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <p className="text-2xl font-semibold tracking-tight">{brand.name}</p>
        </div>
        <section className="rounded-2xl border border-t-4 border-t-primary bg-card p-6 shadow-lg sm:p-8">
          <h1 className="mb-5 text-xl font-semibold">{STRINGS.auth.brandedHeading}</h1>
          <LoginForm />
        </section>
        <p className="mt-6 text-center text-xs text-muted-foreground">{STRINGS.auth.poweredBy}</p>
      </div>
    </main>
  );
}
