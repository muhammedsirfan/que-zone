import { redirect } from 'next/navigation';
import { isPlatformAdminSignedIn } from '@/server/auth/platform';

export default async function Home() {
  redirect((await isPlatformAdminSignedIn()) ? '/platform' : '/dashboard');
}
