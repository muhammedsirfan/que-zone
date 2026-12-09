/** Creates (or confirms) the platform owner login: a sign-in with no business and no tickets. */
import './load-env';
import { randomBytes } from 'node:crypto';
import { createAuthUser } from '@/server/services/users';
import { PLATFORM_ADMIN_FLAG } from '@/server/services/tenancy';
import { args, run } from './cli';

export async function createPlatformAdmin(email: string, password: string): Promise<'created' | 'exists'> {
  try {
    await createAuthUser(email, password, { [PLATFORM_ADMIN_FLAG]: true });
    return 'created';
  } catch (error) {
    if ((error as { code?: string }).code === 'QZ_EMAIL_IN_USE') return 'exists';
    throw error;
  }
}

if (process.argv[1]?.endsWith('create-platform-admin.ts')) {
  run(async () => {
    const a = args(['email', 'password']);
    if (!a.email)
      throw new Error('Usage: pnpm platform:create-admin --email you@company.com [--password ...]');
    const password = a.password ?? randomBytes(12).toString('base64url');
    const result = await createPlatformAdmin(a.email, password);
    process.stdout.write(
      result === 'exists'
        ? 'That email already has a login. Use a new email for the platform owner.\n'
        : `Platform owner created.\n${a.password ? '' : `Password (shown once): ${password}\n`}`,
    );
  });
}
