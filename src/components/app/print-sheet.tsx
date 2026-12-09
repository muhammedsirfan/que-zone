import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { getStrings } from '@/server/auth/words';
import type { Branding } from '@/server/services/tenancy';
import { PrintButton } from './print-button';

export type PrintFormat = 'a4' | 'thermal';

/** `?format=thermal` is the 80 mm roll; anything else is A4. */
export const printFormat = (value: unknown): PrintFormat => (value === 'thermal' ? 'thermal' : 'a4');

/**
 * A page meant for paper (spec §8 Print): the business's logo and contact on top, then the content, in A4 or
 * on an 80 mm receipt roll. Only the sheet is printed; the toolbar and the app's frame are hidden.
 */
export async function PrintSheet({
  format,
  backHref,
  formatHref,
  brand,
  title,
  children,
}: {
  format: PrintFormat;
  backHref: string;
  /** Where the paper choice links to. */
  formatHref: (format: PrintFormat) => string;
  brand: Branding;
  title: string;
  children: React.ReactNode;
}) {
  const STRINGS = await getStrings();
  const thermal = format === 'thermal';
  const page = thermal ? '@page { size: 80mm auto; margin: 3mm; }' : '@page { size: A4; margin: 15mm; }';
  const choice = (value: PrintFormat, label: string) => (
    <Link
      href={formatHref(value)}
      aria-current={format === value ? 'page' : undefined}
      className={`inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium ${
        format === value ? 'bg-primary text-primary-foreground' : 'bg-card'
      }`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <style>{page}</style>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 text-sm text-primary">
          <ArrowLeft aria-hidden className="size-4" />
          {STRINGS.print.back}
        </Link>
        <nav aria-label={STRINGS.print.format} className="flex gap-2">
          {choice('a4', STRINGS.print.a4)}
          {choice('thermal', STRINGS.print.thermal)}
        </nav>
        <PrintButton />
      </div>
      <article
        aria-label={title}
        className={`mx-auto bg-white p-6 text-black shadow-sm print:p-0 print:shadow-none ${
          thermal ? 'w-[72mm] text-[11px] leading-snug' : 'max-w-[180mm] text-sm'
        }`}
      >
        <header className="mb-3 flex items-center gap-3 border-b border-black pb-3">
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- a stored logo of any size, printed as is
            <img src={brand.logoUrl} alt="" className={thermal ? 'h-8 w-auto' : 'h-14 w-auto'} />
          ) : null}
          <div className="min-w-0">
            <p className={`font-semibold ${thermal ? 'text-sm' : 'text-lg'}`}>{brand.name}</p>
            <p className="break-words">
              {[brand.address, brand.phone, brand.email, brand.website].filter(Boolean).join(' · ')}
            </p>
          </div>
        </header>
        {children}
      </article>
    </>
  );
}

/** A label and its value on one line, for the facts at the top of a sheet. */
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-0.5">
      <span>{label}</span>
      <span className="text-right font-medium break-words">{children}</span>
    </div>
  );
}
