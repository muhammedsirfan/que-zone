import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthLayout } from '@/components/app/auth-layout';
import { STRINGS } from '@/shared/strings/en';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = { title: STRINGS.auth.forgotTitle };

export default async function ForgotPasswordPage({ searchParams }: PageProps<'/forgot-password'>) {
  const { failed } = await searchParams;
  return (
    <AuthLayout title={STRINGS.auth.forgotTitle} intro={STRINGS.auth.forgotIntro}>
      <ForgotForm failed={failed === '1'} />
      <Link href="/login" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary">
        {STRINGS.auth.backToSignIn}
      </Link>
    </AuthLayout>
  );
}
