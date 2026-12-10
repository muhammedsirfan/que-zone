import type { Metadata } from 'next';
import { AuthLayout } from '@/components/app/auth-layout';
import { requireSession } from '@/server/auth/actor';
import { STRINGS } from '@/shared/strings/en';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: STRINGS.password.title };

export default async function PasswordPage({ searchParams }: PageProps<'/account/password'>) {
  const session = await requireSession({ allowPendingPassword: true });
  // An invite or reset link (from `/auth/confirm`) is not a temporary password.
  const intro =
    (await searchParams).link === '1'
      ? STRINGS.password.introLink
      : session.member.mustChangePassword
        ? STRINGS.password.intro
        : STRINGS.password.introChange;
  return (
    <AuthLayout title={STRINGS.password.title} intro={intro}>
      <PasswordForm />
    </AuthLayout>
  );
}
