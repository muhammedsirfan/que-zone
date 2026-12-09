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

export default async function AdminPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const pages = adminPages(actor);
  if (pages.length === 0) notFound();
  return (
    <>
      <PageTitle>{STRINGS.admin.title}</PageTitle>
      <ul className="flex max-w-xl flex-col gap-2">
        {pages.map((page) => (
          <li key={page.href} className="rounded-xl border bg-card p-4">
            <Link href={page.href} className="flex min-h-11 items-center font-semibold text-primary">
              {page.title}
            </Link>
            <p className="text-sm text-muted-foreground">{page.hint}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
