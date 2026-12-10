import {
  Bot,
  Camera,
  ChartColumn,
  KanbanSquare,
  Link2,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { CueLogo, CueMark } from '@/components/app/cue-mark';
import { PricingCards, type PricingPlan } from '@/components/app/pricing-cards';
import { buttonVariants } from '@/components/ui/button';
import { STRINGS } from '@/shared/strings/en';

const FEATURE_ICONS = [Camera, QrCode, KanbanSquare, Link2, Bot, ChartColumn, SlidersHorizontal, ShieldCheck];

/**
 * The public front page (M35): what Cue Zone is, how a job moves through it, what it can do and what it costs.
 * Signed-in people never see it; the home route sends them to their own pages.
 */
export function Landing({ plans }: { plans: PricingPlan[] }) {
  const text = STRINGS.landing;
  return (
    <div className="flex flex-1 flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label={STRINGS.app.name}>
            <CueLogo />
          </Link>
          <nav
            aria-label={text.navLabel}
            className="ml-auto hidden items-center gap-6 text-sm font-medium md:flex"
          >
            <a href="#how" className="text-muted-foreground hover:text-foreground">
              {text.navHow}
            </a>
            <a href="#features" className="text-muted-foreground hover:text-foreground">
              {text.navFeatures}
            </a>
            <a href="#pricing" className="text-muted-foreground hover:text-foreground">
              {text.navPricing}
            </a>
          </nav>
          <Link href="/login" className={buttonVariants({ className: 'ml-auto h-10 px-5 md:ml-0' })}>
            {text.signIn}
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero: the words on the left, a ticket as it looks in the app on the right. */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-x-0 top-0 -z-0 h-[36rem] bg-[radial-gradient(60rem_28rem_at_75%_-10%,color-mix(in_oklab,var(--cue-bright)_22%,transparent),transparent)]"
          />
          <div className="relative mx-auto grid w-full max-w-7xl items-center gap-14 px-4 pt-16 pb-20 sm:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:pt-24 lg:pb-28">
            <div>
              <h1 className="max-w-2xl text-[2.6rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance sm:text-6xl">
                {text.heroTitle}
              </h1>
              <p className="mt-6 max-w-xl text-lg text-muted-foreground">{text.heroBody}</p>
              <div className="mt-9 flex flex-wrap gap-3">
                <a href="#pricing" className={buttonVariants({ className: 'h-12 px-6 text-base' })}>
                  {text.seePlans}
                </a>
                <Link
                  href="/login"
                  className={buttonVariants({ variant: 'outline', className: 'h-12 px-6 text-base' })}
                >
                  {text.signIn}
                </Link>
              </div>
              <p className="mt-6 text-sm text-muted-foreground">{text.heroNote}</p>
            </div>
            <HeroTicket />
          </div>
        </section>

        <section id="how" className="scroll-mt-20 border-y bg-card">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
            <h2 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">{text.howTitle}</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">{text.howBody}</p>
            <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
              {text.steps.map((step, index) => (
                <li key={step.title} className="flex flex-col gap-2 bg-card p-6">
                  <span className="text-sm font-bold text-primary tabular-nums">{index + 1}</span>
                  <h3 className="text-lg font-bold tracking-tight">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className="scroll-mt-20">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
            <h2 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">{text.featuresTitle}</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">{text.featuresBody}</p>
            <ul className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {text.features.map((feature, index) => {
                const Icon = FEATURE_ICONS[index % FEATURE_ICONS.length]!;
                return (
                  <li key={feature.title}>
                    <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon aria-hidden className="size-5" />
                    </span>
                    <h3 className="mt-4 font-bold tracking-tight">{feature.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground">{feature.body}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-20 border-t bg-card">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
            <h2 className="max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">{text.pricingTitle}</h2>
            <p className="mt-3 mb-10 max-w-2xl text-muted-foreground">{text.pricingBody}</p>
            <PricingCards plans={plans} />
            <p className="mt-6 text-sm text-muted-foreground">{text.pricingNote}</p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-[linear-gradient(140deg,var(--cue-deep),var(--cue)_70%)] px-8 py-14 text-white sm:px-14">
            <CueMark
              variant="light"
              className="pointer-events-none absolute -top-24 -right-24 size-[26rem] opacity-10"
            />
            <h2 className="relative max-w-xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              {text.ctaTitle}
            </h2>
            <p className="relative mt-3 max-w-xl text-white/80">{text.ctaBody}</p>
            <Link
              href="/login"
              className="relative mt-8 inline-flex h-12 items-center rounded-lg bg-white px-6 font-semibold text-[var(--cue-deep)] hover:bg-white/90"
            >
              {text.signIn}
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:px-6">
          <CueLogo className="text-foreground" />
          <p>{text.footer}</p>
        </div>
      </footer>
    </div>
  );
}

/** A ticket as staff see it, and the customer's view of the same job, drawn in HTML. Decorative. */
function HeroTicket() {
  const t = STRINGS.landing.demo;
  const steps = STRINGS.landing.stepNames;
  const at = 4;
  return (
    <div aria-hidden className="relative mx-auto mb-20 w-full max-w-xl select-none lg:mx-0">
      <div className="rounded-3xl border bg-card p-6 shadow-raised sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-lg border px-2.5 py-1 font-mono text-sm font-semibold">{t.number}</span>
          <span className="rounded-full bg-success-surface px-2.5 py-1 text-xs font-semibold text-success">
            {t.chip}
          </span>
        </div>
        <p className="mt-5 text-xl font-bold tracking-tight">{t.item}</p>
        <p className="text-sm text-muted-foreground">{t.customer}</p>
        <div className="mt-6 flex gap-1.5">
          {steps.map((step, index) => (
            <span
              key={step}
              className={`h-1.5 flex-1 rounded-full ${index < at ? 'bg-primary' : index === at ? 'bg-primary/45' : 'bg-muted'}`}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground">
          <span>{steps[0]}</span>
          <span className="font-semibold text-foreground">{steps[at]}</span>
          <span>{steps[steps.length - 1]}</span>
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-3 border-t pt-5 text-sm">
          {t.facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-xs text-muted-foreground">{fact.label}</dt>
              <dd className="font-semibold">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="absolute -bottom-24 left-6 hidden w-60 rounded-2xl border bg-card p-4 shadow-raised sm:block lg:-left-10">
        <p className="text-xs text-muted-foreground">{t.phoneTitle}</p>
        <p className="mt-1 font-bold">{t.phoneStatus}</p>
        <p className="mt-3 rounded-lg bg-primary px-3 py-2 text-center text-sm font-semibold text-primary-foreground">
          {t.phoneButton}
        </p>
      </div>
    </div>
  );
}
