/**
 * DEVELOPMENT seed: adds "Laptop Service Centre" to an existing local database, without touching the other
 * companies (no db:reset). Staff sign in with real Gmail addresses so the customer assistant (chat and web
 * voice call) can be tried end to end. Run: pnpm exec tsx scripts/seed-laptop-centre.ts
 */
import './seed-quiet-mail';
import './load-env';
import { eq, sql } from 'drizzle-orm';
import { businesses, subscriptions } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { listPlans, startSubscription, topUpByPlatform } from '@/server/services/billing';
import { makePlatformContext } from '@/server/services/tenancy';
import { run } from './cli';
import { seedCompany, type CompanySpec } from './seed-company';
import { LAPTOP_CENTRE_JOBS } from './seed-data/laptop-centre';

const mail = (who: string) => `sirfan.salam+${who}@gmail.com`;

export const SPEC: CompanySpec = {
  name: 'Laptop Service Centre',
  slug: 'laptop-centre',
  ticketPrefix: 'LSC',
  timezone: 'Asia/Dubai',
  currency: 'AED',
  defaultCountry: 'AE',
  template: 'laptops',
  logo: 'laptops',
  color: '#4338ca',
  contact: {
    phone: '+971 4 555 0188',
    email: 'help@laptopservicecentre.example',
    address: 'Office 204, Bur Juman Business Tower, Dubai',
  },
  team: [
    { local: 'admin', name: 'Sirfan (Admin)', roleKey: 'admin', email: mail('laptopadmin') },
    { local: 'manager', name: 'Nisha Kurian', roleKey: 'manager', email: mail('laptopmanager') },
    { local: 'frontdesk', name: 'Farah Siddiqui', roleKey: 'reception', email: mail('laptopfrontdesk') },
    { local: 'technician1', name: 'Vikram Shetty', roleKey: 'technician', email: mail('laptoptechnician1') },
    { local: 'technician2', name: 'Omar Haddad', roleKey: 'technician', email: mail('laptoptechnician2') },
  ],
  jobs: LAPTOP_CENTRE_JOBS,
  label: {
    name: 'Laptop sticker 50 × 30 mm',
    widthMm: 50,
    heightMm: 30,
    qrSizeMm: 24,
    fields: ['ticket_number', 'item_index', 'item_summary'],
    layout: { qrPosition: 'left', showLogo: false, fontScale: 0.8, marginMm: 1.5 },
  },
};

/** Premium plan, 250 AED of AI credits and the assistant on all day in three languages (once). */
export async function setupLaptopCentre(ownerId: string): Promise<void> {
  const [row] = await withSystem((tx) =>
    tx
      .select({ id: businesses.id, settings: businesses.settings, sub: subscriptions.id })
      .from(businesses)
      .leftJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
      .where(eq(businesses.slug, SPEC.slug)),
  );
  if (!row) throw new Error('The company was not created');
  if (!row.sub) {
    const platform = makePlatformContext(ownerId);
    const premium = (await listPlans()).find((p) => p.key === 'premium');
    if (!premium) throw new Error('plan premium missing (run db:migrate)');
    // Band 4-7 staff: the team has five people.
    await startSubscription(platform, row.id, {
      planId: premium.id,
      bandId: premium.bands[1]!.id,
      trialDays: 0,
    });
    await topUpByPlatform(platform, row.id, { amount: '250', note: 'Opening AI credits' });
    // The assistant answers in all three languages, every day, all day, so it can be tried at any time.
    const voice = {
      enabled: true,
      languages: ['en', 'ar', 'hi'],
      greeting: { en: '', ar: '', hi: '' },
      hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '00:00', close: '23:59' })),
    };
    await withSystem((tx) =>
      tx
        .update(businesses)
        .set({ settings: { ...(row.settings as object), voice } })
        .where(eq(businesses.id, row.id)),
    );
    process.stdout.write(`${SPEC.slug}: Premium plan, 250 AED credits, assistant on (en, ar, hi)\n`);
  }
}

// Imported by seed-demo.ts: run only when started as this script.
if (/seed-laptop-centre\.ts$/.test(process.argv[1] ?? ''))
  run(async () => {
    const password = process.env.SEED_DEFAULT_PASSWORD;
    if (!password) throw new Error('SEED_DEFAULT_PASSWORD is not set (development only).');
    const [owner] = await withSystem((tx) =>
      tx.execute<{ id: string }>(sql`select id from auth.users where email = 'admin@cuezone.ubnhb'`),
    );
    if (!owner) throw new Error('Run pnpm db:seed first: the platform owner admin@cuezone.ubnhb is missing.');

    await seedCompany(SPEC, password);
    await setupLaptopCentre(owner.id);
    for (const person of SPEC.team) process.stdout.write(`  ${person.roleKey.padEnd(10)} ${person.email}\n`);
    process.stdout.write('Password: SEED_DEFAULT_PASSWORD in .env.local\n');
  });
