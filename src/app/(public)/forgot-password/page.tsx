import type { Metadata } from 'next';
import Link from 'next/link';
import { STRINGS } from '@/shared/strings/en';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = { title: STRINGS.auth.forgotTitle };

export default async function ForgotPasswordPage({ searchParams }: PageProps<'/forgot-password'>) {
  const { failed } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center bg-background p-4">
      <section className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-lg sm:p-8">
        <h1 className="mb-2 text-xl font-semibold">{STRINGS.auth.forgotTitle}</h1>
        <p className="mb-5 text-sm text-muted-foreground">{STRINGS.auth.forgotIntro}</p>
        <ForgotForm failed={failed === '1'} />
        <Link href="/login" className="mt-4 inline-flex min-h-11 items-center text-sm text-primary">
          {STRINGS.auth.backToSignIn}
        </Link>
      </section>
    </main>
  );
}
