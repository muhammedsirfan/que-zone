/** DEVELOPMENT seed. The only place with sample data. */
import './load-env';
import { eq } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { DEFAULT_ROLES, provisionBusiness } from '@/server/services/tenancy';
import { run } from './cli';
import { createStaff } from './staff';

const BUSINESSES = [
  { name: 'Demo Repair Co', slug: 'demo', timezone: 'Asia/Dubai', currency: 'AED', defaultCountry: 'AE' },
  {
    name: 'Other Service Co',
    slug: 'other',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    defaultCountry: 'IN',
  },
];

run(async () => {
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password) throw new Error('SEED_DEFAULT_PASSWORD is not set (development only).');

  for (const spec of BUSINESSES) {
    const existing = await withSystem((tx) =>
      tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, spec.slug)),
    );
    if (existing.length > 0) {
      process.stdout.write(`${spec.slug}: already seeded, skipped\n`);
      continue;
    }
    const { businessId } = await provisionBusiness(spec);
    for (const role of DEFAULT_ROLES) {
      await createStaff({
        businessId,
        email: `${role.key}@${spec.slug}.test`,
        displayName: `${spec.name} ${role.name}`,
        roleKey: role.key,
        mustChangePassword: false,
        password,
      });
    }
    process.stdout.write(`${spec.slug}: created with admin|manager|reception|technician@${spec.slug}.test\n`);
  }
  process.stdout.write('Password: see SEED_DEFAULT_PASSWORD in .env.local\n');
});
