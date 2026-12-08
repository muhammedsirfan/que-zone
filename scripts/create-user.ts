/** Creates a staff user in an existing business. */
import './load-env';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { args, run } from './cli';
import { createStaff } from './staff';

run(async () => {
  const a = args(['business', 'email', 'name', 'role']);
  if (!a.business || !a.email || !a.name || !a.role) {
    throw new Error('Usage: pnpm user:create --business <slug> --email <email> --name <name> --role <role>');
  }
  const [business] = await withSystem((tx) =>
    tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, a.business!)),
  );
  if (!business) throw new Error(`No business with slug ${a.business}`);
  const password = randomBytes(12).toString('base64url');
  await createStaff({
    businessId: business.id,
    email: a.email,
    displayName: a.name,
    roleKey: a.role,
    mustChangePassword: true,
    password,
  });
  process.stdout.write(`User created.\nTemporary password (shown once): ${password}\n`);
});
