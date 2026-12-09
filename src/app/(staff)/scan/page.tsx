import type { Metadata } from 'next';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { Scanner } from './scanner';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.scan.title };
}

/** Camera and USB scanner (spec §8 Scan). What a scan opens is decided on `/s/{token}`. */
export default async function ScanPage() {
  await requireSession();
  const STRINGS = await getStrings();
  return (
    <>
      <PageTitle>{STRINGS.scan.heading}</PageTitle>
      <Scanner />
    </>
  );
}
