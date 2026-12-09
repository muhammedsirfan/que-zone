/** DEVELOPMENT seed. The only place with sample data. */
import './load-env';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { DEFAULT_ROLES, provisionBusiness } from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { loadSession } from '@/server/services/users';
import { run } from './cli';
import { createStaff } from './staff';

const BUSINESSES = [
  { name: 'Demo Repair Co', slug: 'demo', timezone: 'Asia/Dubai', currency: 'AED', defaultCountry: 'AE' },
  {
    name: 'Vehicle Demo Co',
    slug: 'vehicles',
    timezone: 'Asia/Dubai',
    currency: 'AED',
    defaultCountry: 'AE',
    template: 'vehicles' as const,
  },
  {
    name: 'Other Service Co',
    slug: 'other',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    defaultCountry: 'IN',
  },
];

const DEMO_TICKETS = [
  ['Ahmed Ali', '0501000001', 'Laptop', 'Dell', 'Latitude 5420', 'Does not power on'],
  ['Priya Nair', '0501000002', 'Phone', 'Samsung', 'Galaxy S23', 'Cracked screen'],
  ['John Mathew', '0501000003', 'Laptop', 'Lenovo', 'ThinkPad T14', 'Battery drains in an hour'],
  ['Fatima Hassan', '0501000004', 'Tablet', 'Apple', 'iPad Air', 'Charging port is loose'],
  ['Ravi Kumar', '0501000005', 'Desktop', 'HP', 'Pavilion', 'Restarts by itself'],
] as const;

/** Sample customers and tickets, created through the services like real ones. */
async function seedTickets(adminUserId: string, technicianUserId: string) {
  const session = await loadSession(adminUserId, randomUUID());
  if (!session) throw new Error('The seeded admin has no session');
  const types = await listServiceTypes(session.actor);
  const electronics = types.find((t) => t.name.startsWith('Laptop')) ?? types[0]!;
  for (const [index, [fullName, phone, itemType, itemBrand, itemModel, problem]] of DEMO_TICKETS.entries()) {
    await createTicket(session.actor, {
      fullName,
      phone,
      serviceTypeId: electronics.id,
      itemType,
      itemBrand,
      itemModel,
      problemDescription: problem,
      assignedTechnicianId: index < 2 ? technicianUserId : undefined,
    });
  }
}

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
    const userIds: Record<string, string> = {};
    for (const role of DEFAULT_ROLES) {
      userIds[role.key] = await createStaff({
        businessId,
        email: `${role.key}@${spec.slug}.test`,
        displayName: `${spec.name} ${role.name}`,
        roleKey: role.key,
        mustChangePassword: false,
        password,
      });
    }
    if (spec.slug === 'demo') await seedTickets(userIds.admin!, userIds.technician!);
    process.stdout.write(`${spec.slug}: created with admin|manager|reception|technician@${spec.slug}.test\n`);
  }
  process.stdout.write('Password: see SEED_DEFAULT_PASSWORD in .env.local\n');
});
