import 'server-only';
import { headers } from 'next/headers';

/** The nonce `src/proxy.ts` put in this request's content security policy, for our own inline scripts. */
export async function getNonce(): Promise<string | undefined> {
  const policy = (await headers()).get('content-security-policy') ?? '';
  return /'nonce-([^']+)'/.exec(policy)?.[1];
}
