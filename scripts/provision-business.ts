/** Platform owner only: creates a business from the product defaults plus its first admin. */
import './load-env';
import { randomBytes } from 'node:crypto';
import { TEMPLATE_KEYS, type TemplateKey } from '@/shared/domain/enums';
import { provisionBusiness } from '@/server/services/tenancy';
import { args, run } from './cli';
import { createStaff } from './staff';

run(async () => {
  const a = args([
    'name',
    'slug',
    'admin-email',
    'admin-name',
    'timezone',
    'currency',
    'country',
    'prefix',
    'template',
  ]);
  if (!a.name || !a.slug || !a['admin-email'] || !a['admin-name']) {
    throw new Error(
      'Usage: pnpm provision:business --name "Acme Repair" --slug acme --admin-email a@acme.test ' +
        '--admin-name "Asha" [--timezone Asia/Dubai] [--currency AED] [--country AE] [--prefix QZ] ' +
        `[--template ${TEMPLATE_KEYS.join('|')}]`,
    );
  }
  const { businessId } = await provisionBusiness({
    name: a.name,
    slug: a.slug,
    timezone: a.timezone,
    currency: a.currency,
    defaultCountry: a.country,
    ticketPrefix: a.prefix,
    template: a.template as TemplateKey | undefined,
  });
  const password = randomBytes(12).toString('base64url');
  await createStaff({
    businessId,
    email: a['admin-email'],
    displayName: a['admin-name'],
    roleKey: 'admin',
    mustChangePassword: true,
    password,
  });
  process.stdout.write(`Business ${businessId} created.\nTemporary password (shown once): ${password}\n`);
});
