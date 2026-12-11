/** DEVELOPMENT seed. The only place with sample data. */
import './load-env';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { DEFAULT_ROLES, provisionBusiness } from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { loadSession } from '@/server/services/users';
import { run } from './cli';
import { createPlatformAdmin } from './create-platform-admin';
import { seedCompany, type CompanySpec } from './seed-company';
import { AUTOCARE_JOBS } from './seed-data/autocare';
import { COOLFIX_JOBS } from './seed-data/coolfix';
import { LAPTOP_JOBS } from './seed-data/laptops';
import { MOBILE_JOBS } from './seed-data/mobile';
import { seedBilling } from './seed-billing';
import { seedHistory } from './seed-history';
import { seedVoice } from './seed-voice';
import { createStaff } from './staff';

const BUSINESSES = [
  // One business type, so one service type: New ticket asks no "which kind of job" (spec §17 item 5).
  {
    name: 'Demo Repair Co',
    slug: 'demo',
    timezone: 'Asia/Dubai',
    currency: 'AED',
    defaultCountry: 'AE',
    template: 'electronics' as const,
  },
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
      email: `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`,
      serviceTypeId: electronics.id,
      items: [{ itemType, brand: itemBrand, model: itemModel, problem }],
      assignedTechnicianId: index < 2 ? technicianUserId : undefined,
    });
  }
}

const team = (names: [admin: string, manager: string, front: string, tech1: string, tech2: string]) =>
  [
    { local: 'admin', name: names[0], roleKey: 'admin' },
    { local: 'manager', name: names[1], roleKey: 'manager' },
    { local: 'frontdesk', name: names[2], roleKey: 'reception' },
    { local: 'technician1', name: names[3], roleKey: 'technician' },
    { local: 'technician2', name: names[4], roleKey: 'technician' },
  ] as const;

const UAE = { timezone: 'Asia/Dubai', currency: 'AED', defaultCountry: 'AE' };

/** The sales demo companies (spec §12): different trades, brands and label sizes. */
export const COMPANIES: CompanySpec[] = [
  {
    ...UAE,
    name: 'Gulf Laptop Care',
    slug: 'laptops',
    ticketPrefix: 'GLC',
    template: 'laptops',
    color: '#0e7490',
    contact: {
      phone: '+971 4 555 0142',
      email: 'help@gulflaptopcare.example',
      address: 'Shop 12, Al Karama Centre, Dubai',
      website: 'https://gulflaptopcare.example',
    },
    team: team(['Hana Rahman', 'Omar Farouk', 'Sara Thomas', 'Arjun Menon', 'Lina Haddad']),
    jobs: LAPTOP_JOBS,
    label: {
      name: 'Laptop sticker 50 × 50 mm',
      widthMm: 50,
      heightMm: 50,
      qrSizeMm: 25,
      fields: ['ticket_number', 'item_index', 'item_summary'],
      layout: { qrPosition: 'top', showLogo: true, fontScale: 0.8, align: 'center' },
    },
  },
  {
    ...UAE,
    name: 'Falcon Auto Service',
    slug: 'autocare',
    ticketPrefix: 'FAS',
    template: 'vehicles',
    color: '#9a3412',
    contact: {
      phone: '+971 4 555 0177',
      email: 'service@falconauto.example',
      address: 'Warehouse 7, Al Quoz Industrial Area 3, Dubai',
    },
    team: team(['Rashid Al Mheiri', 'Neha Kapoor', 'Joanna Cruz', 'Bilal Akhtar', 'Stefan Ionescu']),
    jobs: AUTOCARE_JOBS,
    label: {
      name: 'Windscreen tag 100 × 75 mm',
      widthMm: 100,
      heightMm: 75,
      qrSizeMm: 50,
      fields: [
        'ticket_number',
        'item_index',
        'item_identifier',
        'item_summary',
        'received_date',
        'business_phone',
      ],
      layout: { qrPosition: 'left', showLogo: true, border: 'thin', fontScale: 0.8, marginMm: 3 },
    },
  },
  {
    ...UAE,
    name: 'PhoneDoc Mobile Repair',
    slug: 'mobile',
    ticketPrefix: 'PD',
    template: 'mobile',
    color: '#be123c',
    contact: {
      phone: '+971 6 555 0190',
      email: 'hello@phonedoc.example',
      address: 'Kiosk 3, City Centre, Sharjah',
    },
    team: team(['Mariam Saleh', 'Kiran Rao', 'Dana Yousef', 'Ahmad Jaber', 'Ritu Sharma']),
    jobs: MOBILE_JOBS,
    label: {
      name: 'Phone sticker 40 × 30 mm',
      widthMm: 40,
      heightMm: 30,
      qrSizeMm: 20,
      fields: ['ticket_number', 'item_index', 'item_summary'],
      layout: { qrPosition: 'left', fontScale: 0.8, marginMm: 1 },
    },
  },
  {
    ...UAE,
    name: 'Coolfix Appliances',
    slug: 'coolfix',
    ticketPrefix: 'CFX',
    template: 'appliances',
    color: '#0f766e',
    contact: {
      phone: '+971 7 555 0110',
      email: 'jobs@coolfix.example',
      address: 'Al Nakheel, Ras Al Khaimah',
    },
    team: team(['Tom Fernandes', 'Huda Kareem', 'Anita Joseph', 'Saeed Anwar', 'Paolo Reyes']),
    jobs: COOLFIX_JOBS,
    label: {
      name: 'Appliance sticker 60 × 40 mm',
      widthMm: 60,
      heightMm: 40,
      qrSizeMm: 30,
      fields: ['ticket_number', 'item_index', 'item_summary', 'business_phone'],
    },
  },
];

// Imported by seed-demo.ts for its company specs: run only when started as this script.
if (/[\\/]seed\.ts$/.test(process.argv[1] ?? ''))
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
      process.stdout.write(
        `${spec.slug}: created with admin|manager|reception|technician@${spec.slug}.test\n`,
      );
    }
    for (const company of COMPANIES) await seedCompany(company, password);
    const platform = await createPlatformAdmin('admin@cuezone.ubnhb', password);
    process.stdout.write(`platform owner admin@cuezone.ubnhb: ${platform}\n`);
    const [owner] = await withSystem((tx) =>
      tx.execute<{ id: string }>(sql`select id from auth.users where email = 'admin@cuezone.ubnhb'`),
    );
    if (owner) await seedBilling(owner.id);
    if (owner) await seedVoice(owner.id);
    await seedHistory();
    process.stdout.write('Password: see SEED_DEFAULT_PASSWORD in .env.local\n');
  });
