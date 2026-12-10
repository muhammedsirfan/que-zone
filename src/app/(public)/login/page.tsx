import type { Metadata } from 'next';
import { AuthLayout } from '@/components/app/auth-layout';
import { safeNext } from '@/shared/domain/safe-next';
import { STRINGS } from '@/shared/strings/en';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: STRINGS.auth.title };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error, next } = await searchParams;
  return (
    <AuthLayout title={STRINGS.auth.welcomeBack} intro={STRINGS.auth.signInIntro}>
      <LoginForm
        initialError={error === 'no_access' ? STRINGS.auth.noAccess : undefined}
        next={safeNext(next)}
      />
    </AuthLayout>
  );
}
