import { Check } from 'lucide-react';
import Image from 'next/image';
import { cn } from 'cn';
import { STRINGS } from '@/shared/strings/en';
import { CueLogo, CueMark } from './cue-mark';

/**
 * The frame of the sign-in, forgot-password and set-password screens (M35): on a computer a coloured panel
 * on the left says what the product is for, and the form sits on the right; on a phone only the form shows.
 * `company` swaps the Cue Zone panel for the company's own name, logo and colour (the `/w/[slug]` page).
 */
export function AuthLayout({
  title,
  intro,
  company,
  children,
}: {
  title: string;
  intro?: string;
  company?: { name: string; logoUrl: string | null };
  children: React.ReactNode;
}) {
  const text = STRINGS.auth;
  return (
    <main className="grid flex-1 bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside
        className={cn(
          'relative hidden overflow-hidden p-10 text-white lg:flex lg:flex-col xl:p-14',
          company
            ? 'bg-primary'
            : 'bg-[linear-gradient(150deg,var(--cue-deep)_0%,var(--cue)_62%,var(--cue-bright)_130%)]',
        )}
      >
        {/* The mark, large and faint, runs off the panel's edge: the one decorative touch on the screen. */}
        <CueMark
          variant="light"
          className="pointer-events-none absolute -right-40 -bottom-40 size-[34rem] opacity-[0.09]"
        />
        {company ? <CompanyName company={company} /> : <CueLogo light className="text-white" />}
        <div className="relative mt-auto max-w-md">
          <p className="text-[2.15rem] leading-[1.15] font-bold tracking-tight text-balance">
            {company ? text.companyPanelTitle : text.panelTitle}
          </p>
          {company ? null : (
            <ul className="mt-8 flex flex-col gap-4 text-[15px] text-white">
              {text.panelPoints.map((point) => (
                <li key={point} className="flex gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-white/15">
                    <Check aria-hidden className="size-3.5" />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="relative mt-12 text-xs text-white">{company ? text.poweredBy : text.panelFoot}</p>
      </aside>

      <div className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[25rem]">
          <div className="mb-8 lg:hidden">{company ? <CompanyName company={company} /> : <CueLogo />}</div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-[1.75rem]">{title}</h1>
          {intro ? <p className="mt-2 text-sm text-muted-foreground">{intro}</p> : <div className="h-1" />}
          <div className="mt-7">{children}</div>
          {company ? (
            <p className="mt-10 flex items-center gap-2 text-xs text-muted-foreground lg:hidden">
              <CueMark className="size-5" />
              {text.poweredBy}
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function CompanyName({ company }: { company: { name: string; logoUrl: string | null } }) {
  return (
    <span className="relative inline-flex items-center gap-3">
      {company.logoUrl ? (
        <Image
          src={company.logoUrl}
          alt=""
          width={48}
          height={48}
          unoptimized
          className="size-11 rounded-xl bg-white object-contain p-1"
        />
      ) : (
        <span
          aria-hidden
          className="flex size-11 items-center justify-center rounded-xl bg-white/15 text-lg font-bold ring-1 ring-white/25 lg:bg-white/15 max-lg:bg-primary max-lg:text-primary-foreground"
        >
          {company.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="text-lg font-bold tracking-tight">{company.name}</span>
    </span>
  );
}
