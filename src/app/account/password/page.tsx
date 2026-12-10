import type { Metadata } from 'next';
import { AuthLayout } from '@/components/app/auth-layout';
import { requireSession } from '@/server/auth/actor';
import { STRINGS } from '@/shared/strings/en';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: STRINGS.password.title };

export default async function PasswordPage() {
  await requireSession({ allowPendingPassword: true });
  return (
    <AuthLayout title={STRINGS.password.title} intro={STRINGS.password.intro}>
      <PasswordForm />
    </AuthLayout>
  );
}
