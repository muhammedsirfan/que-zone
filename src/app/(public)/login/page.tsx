import { Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import { safeNext } from '@/shared/domain/safe-next';
import { STRINGS } from '@/shared/strings/en';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: STRINGS.auth.title };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { error, next } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
            <Ticket aria-hidden className="size-8" />
          </span>
          <p>
            <span className="block text-2xl font-semibold tracking-tight">{STRINGS.app.name}</span>
            <span className="block text-sm text-muted-foreground">{STRINGS.app.description}</span>
          </p>
        </div>
        <section className="rounded-2xl border bg-card p-6 shadow-lg sm:p-8">
          <h1 className="mb-5 text-xl font-semibold">{STRINGS.auth.title}</h1>
          <LoginForm
            initialError={error === 'no_access' ? STRINGS.auth.noAccess : undefined}
            next={safeNext(next)}
          />
        </section>
      </div>
    </main>
  );
}
