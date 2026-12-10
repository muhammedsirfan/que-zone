import {
  ChevronRight,
  History,
  Rocket,
  BarChart3,
  CreditCard,
  Headset,
  PhoneCall,
  ListChecks,
  Printer,
  Settings,
  SlidersHorizontal,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adminPages } from '@/components/app/admin-pages';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.admin.title };
}

const ICONS: Record<string, LucideIcon> = {
  '/admin/settings': Settings,
  '/admin/users': Users,
  '/admin/billing': CreditCard,
  '/reports': BarChart3,
  '/admin/voice': Headset,
  '/callbacks': PhoneCall,
  '/admin/label-presets': Printer,
  '/admin/service-types': Tags,
  '/admin/fields': SlidersHorizontal,
  '/admin/steps': ListChecks,
  '/admin/audit': History,
  '/welcome': Rocket,
};

export default async function AdminPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const pages = adminPages(actor);
  if (pages.length === 0) notFound();
  return (
    <>
      <PageTitle>{STRINGS.admin.title}</PageTitle>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {pages.map((page) => {
          const Icon = ICONS[page.href] ?? Settings;
          return (
            <li key={page.href}>
              <Link
                href={page.href}
                className="group flex h-full min-h-28 items-start gap-4 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{page.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{page.hint}</span>
                </span>
                <ChevronRight
                  aria-hidden
                  className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
