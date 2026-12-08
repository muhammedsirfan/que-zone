import { Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import { Panel } from '@/components/app/panel';
import { STRINGS } from '@/shared/strings/en';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: STRINGS.auth.title };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-4">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Ticket aria-hidden className="size-7" />
        </span>
        <p>
          <span className="block text-xl font-semibold">{STRINGS.app.name}</span>
          <span className="block text-sm text-muted-foreground">{STRINGS.app.description}</span>
        </p>
      </div>
      <Panel>
        <h1 className="mb-4 text-xl font-semibold">{STRINGS.auth.title}</h1>
        <LoginForm initialError={error === 'no_access' ? STRINGS.auth.noAccess : undefined} />
      </Panel>
    </main>
  );
}
