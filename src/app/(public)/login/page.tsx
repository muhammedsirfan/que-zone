import type { Metadata } from 'next';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { STRINGS } from '@/shared/strings/en';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: STRINGS.auth.title };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center p-4">
      <Card>
        <CardHeader>
          <p className="text-sm font-medium text-muted-foreground">{STRINGS.app.name}</p>
          <h1 className="text-xl font-semibold">{STRINGS.auth.title}</h1>
        </CardHeader>
        <CardContent>
          <LoginForm initialError={error === 'no_access' ? STRINGS.auth.noAccess : undefined} />
        </CardContent>
      </Card>
    </main>
  );
}
