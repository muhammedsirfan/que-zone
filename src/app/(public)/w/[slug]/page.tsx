import type { Metadata } from 'next';
import { AuthLayout } from '@/components/app/auth-layout';
import { notFound } from 'next/navigation';
import { getPublicBrandingBySlug } from '@/server/services/tenancy';
import { safeNext } from '@/shared/domain/safe-next';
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
export default async function BrandedLoginPage({ params, searchParams }: PageProps<'/w/[slug]'>) {
  const brand = await getPublicBrandingBySlug((await params).slug);
  if (!brand) notFound();
  // At the root, where --primary is computed. `getPublicBrandingBySlug` returns a checked #rrggbb only.
  const theme = `:root { --brand-primary: ${brand.color}; }`;
  return (
    <>
      <style>{theme}</style>
      <AuthLayout
        title={STRINGS.auth.brandedHeading}
        intro={STRINGS.auth.signInIntro}
        company={{ name: brand.name, logoUrl: brand.logoUrl }}
      >
        <LoginForm next={safeNext((await searchParams).next)} />
      </AuthLayout>
    </>
  );
}
