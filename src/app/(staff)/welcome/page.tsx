import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from 'cn';
import { ActionForm } from '@/components/app/action-form';
import { RequiredHint } from '@/components/app/form';
import { PageTitle, Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { listPresets } from '@/server/services/labels';
import { listRoles, type ActorContext } from '@/server/services/permissions';
import {
  getBranding,
  getOnboarding,
  getSettings,
  ONBOARDING_STEPS,
  type OnboardingStep,
} from '@/server/services/tenancy';
import { listStaff } from '@/server/services/users';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { AddUserForm } from '../admin/users/user-forms';
import { skipSetupAction } from './actions';
import { DetailsStep } from './details-step';
import { LabelStep } from './label-step';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.welcome.title };
}

/** Where each step can be changed later (Q158): the setup page only collects the first values. */
const LATER: Record<Exclude<OnboardingStep, 'ticket'>, string> = {
  details: '/admin/settings',
  staff: '/admin/users',
  label: '/admin/label-presets',
};

/**
 * The setup wizard for a new business (Q126, Q158): four steps in order, one on screen at a time, each with
 * Back and Next. Each step still ticks itself from the data, so a step done elsewhere shows as done here.
 */
export default async function WelcomePage({ searchParams }: PageProps<'/welcome'>) {
  const STRINGS = await getStrings();
  const text = STRINGS.welcome;
  const { actor } = await requireSession();
  if (!can(actor, 'business.settings.manage')) notFound();
  const onboarding = await getOnboarding(actor);
  const finished = onboarding.doneCount === onboarding.total;
  const asked = (await searchParams).step;
  const step: OnboardingStep =
    ONBOARDING_STEPS.find((s) => s === asked) ??
    ONBOARDING_STEPS.find((s) => !onboarding.done[s]) ??
    'details';
  const index = ONBOARDING_STEPS.indexOf(step);
  const previous = ONBOARDING_STEPS[index - 1];
  const next = ONBOARDING_STEPS[index + 1];
  const href = (s: OnboardingStep) => `/welcome?step=${s}`;
  const copy = text.steps[step];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageTitle>{text.title}</PageTitle>
        <p className="text-muted-foreground">{finished ? text.allDone : text.intro}</p>
      </div>

      <nav aria-label={text.title}>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {ONBOARDING_STEPS.map((s, n) => {
            const done = onboarding.done[s];
            const current = s === step;
            return (
              <li key={s}>
                <Link
                  href={href(s)}
                  aria-current={current ? 'step' : undefined}
                  className={cn(
                    'flex min-h-14 items-center gap-3 rounded-xl border bg-card px-3 py-2 text-sm',
                    current && 'border-primary ring-1 ring-primary',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full font-semibold',
                      done
                        ? 'bg-success text-white'
                        : current
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted',
                    )}
                  >
                    {done ? <Check className="size-4" /> : n + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{text.steps[s].title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {done ? text.done : text.todo}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>

      <Panel
        title={fmt(STRINGS.common.numbered, { n: index + 1, text: copy.title })}
        description={
          <>
            <span className="block">
              {fmt(text.stepOf, { n: index + 1, total: ONBOARDING_STEPS.length, body: copy.body })}
            </span>
            {step !== 'ticket' ? (
              <span className="mt-1 block">
                {text.later}{' '}
                <Link href={LATER[step]} className="underline">
                  {text.steps[step].link}
                </Link>
              </span>
            ) : null}
          </>
        }
      >
        {step === 'details' ? (
          <>
            <RequiredHint />
            <Details actor={actor} nextHref={href('staff')} />
          </>
        ) : step === 'staff' ? (
          <StaffStep actor={actor} />
        ) : step === 'label' ? (
          <LabelStep presets={can(actor, 'label_preset.manage') ? await listPresets(actor) : []} />
        ) : (
          <Link href="/tickets/new" className={buttonVariants({ className: 'h-11 self-start px-5' })}>
            {text.steps.ticket.action}
          </Link>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t pt-4">
          {previous ? (
            <Link
              href={href(previous)}
              className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}
            >
              {text.back}
            </Link>
          ) : null}
          {/* The details step has its own "Save and continue"; here Next moves on without saving anything. */}
          {next ? (
            <Link
              href={href(next)}
              className={buttonVariants({
                variant: step === 'details' ? 'ghost' : 'default',
                className: 'h-11 px-4',
              })}
            >
              {step === 'details' ? text.skipStep : text.next}
            </Link>
          ) : (
            <Link
              href="/dashboard"
              className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}
            >
              {text.finish}
            </Link>
          )}
        </div>
      </Panel>

      {!finished && !onboarding.dismissed ? (
        <div>
          <ActionForm action={skipSetupAction} submit={text.skip} done={text.skipped} variant="outline" />
        </div>
      ) : null}
    </div>
  );
}

/** The staff step: who is already in, and the same form as Admin, Staff. Nobody is needed to go on. */
async function StaffStep({ actor }: { actor: ActorContext }) {
  if (!can(actor, 'user.manage')) return null;
  const text = (await getStrings()).welcome;
  const [staff, roles] = await Promise.all([listStaff(actor), listRoles(actor)]);
  const others = staff.filter((member) => member.isActive && member.userId !== actor.userId);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div>
        {others.length ? (
          <ul className="divide-y rounded-xl border">
            {others.map((member) => (
              <li
                key={member.membershipId}
                className="flex min-h-11 flex-wrap items-center gap-x-3 px-3 py-2"
              >
                <span className="font-medium">{member.displayName}</span>
                <span className="text-sm text-muted-foreground">{member.roleName}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{text.staffNone}</p>
        )}
        <p className="mt-3 text-sm text-muted-foreground">{text.staffAlone}</p>
      </div>
      <AddUserForm roles={roles} />
    </div>
  );
}

/** The details step with today's values. A logo given as a link is not an uploaded one (it has no Remove). */
async function Details({ actor, nextHref }: { actor: ActorContext; nextHref: string }) {
  const [settings, brand] = await Promise.all([getSettings(actor), getBranding(actor.businessId)]);
  return (
    <DetailsStep
      values={settings}
      logoUrl={brand.logoUrl}
      hasUploadedLogo={brand.logoUrl !== null && brand.logoUrl !== (settings.logoUrl || null)}
      nextHref={nextHref}
    />
  );
}
