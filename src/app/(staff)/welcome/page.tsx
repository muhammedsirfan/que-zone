import { CheckCircle2, Circle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/app/action-form';
import { PageTitle } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { getOnboarding, ONBOARDING_STEPS, type OnboardingStep } from '@/server/services/tenancy';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { skipSetupAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.welcome.title };
}

const HREF: Record<OnboardingStep, string> = {
  details: '/admin/settings',
  logo: '/admin/settings',
  colour: '/admin/settings',
  label: '/admin/label-presets',
  staff: '/admin/users',
  ticket: '/tickets/new',
};

/** The setup checklist for a new business (Q126). Each step ticks itself; the order is only a suggestion. */
export default async function WelcomePage() {
  const STRINGS = await getStrings();
  const text = STRINGS.welcome;
  const { actor } = await requireSession();
  if (!can(actor, 'business.settings.manage')) notFound();
  const onboarding = await getOnboarding(actor);
  const finished = onboarding.doneCount === onboarding.total;
  const next = ONBOARDING_STEPS.find((step) => !onboarding.done[step]);

  return (
    <div className="max-w-3xl">
      <PageTitle>{text.title}</PageTitle>
      <p className="mb-4 text-muted-foreground">{finished ? text.allDone : text.intro}</p>
      <div className="mb-6 flex items-center gap-3">
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={onboarding.total}
          aria-valuenow={onboarding.doneCount}
          aria-label={text.title}
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(onboarding.doneCount / onboarding.total) * 100}%` }}
          />
        </div>
        <span className="shrink-0 text-sm text-muted-foreground">
          {fmt(text.progress, { done: onboarding.doneCount, total: onboarding.total })}
        </span>
      </div>

      <ol className="flex flex-col gap-3">
        {ONBOARDING_STEPS.map((step, index) => {
          const done = onboarding.done[step];
          const copy = text.steps[step];
          return (
            <li
              key={step}
              className={`flex flex-wrap items-start gap-4 rounded-xl border bg-card p-4 sm:flex-nowrap ${
                step === next ? 'border-primary' : ''
              }`}
            >
              {done ? (
                <CheckCircle2 aria-hidden className="mt-0.5 size-6 shrink-0 text-success" />
              ) : (
                <Circle aria-hidden className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">
                  {fmt(STRINGS.common.numbered, { n: index + 1, text: copy.title })}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{copy.body}</p>
                <p className="mt-1 text-xs font-medium">{done ? text.done : text.todo}</p>
              </div>
              <Link
                href={HREF[step]}
                className={buttonVariants({
                  variant: step === next ? 'default' : 'outline',
                  className: 'h-11 shrink-0 px-4',
                })}
              >
                {copy.action}
              </Link>
            </li>
          );
        })}
      </ol>

      {!finished && !onboarding.dismissed ? (
        <div className="mt-6">
          <ActionForm action={skipSetupAction} submit={text.skip} done={text.skipped} variant="outline" />
        </div>
      ) : null}
    </div>
  );
}
