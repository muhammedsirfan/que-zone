import Link from 'next/link';
import { STRINGS } from '@/shared/strings/en';

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-xl font-semibold">{STRINGS.notFound.title}</h1>
      <Link href="/dashboard" className="underline">
        {STRINGS.notFound.back}
      </Link>
    </main>
  );
}
