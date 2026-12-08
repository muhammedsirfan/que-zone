import type { Metadata } from 'next';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { requireSession } from '@/server/auth/actor';
import { STRINGS } from '@/shared/strings/en';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: STRINGS.password.title };

export default async function PasswordPage() {
  await requireSession({ allowPendingPassword: true });
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-4">
      <Card>
        <CardHeader>
          <h1 className="text-xl font-semibold">{STRINGS.password.title}</h1>
          <p className="text-sm text-muted-foreground">{STRINGS.password.intro}</p>
        </CardHeader>
        <CardContent>
          <PasswordForm />
        </CardContent>
      </Card>
    </main>
  );
}
