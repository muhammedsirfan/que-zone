/**
 * DEMO seed for a hosted demo database: three companies, the platform owner, plans, voice history and
 * company ages, and nothing else. Uses the same building blocks as `pnpm db:seed`; sends no email.
 *
 *   pnpm exec tsx scripts/seed-demo.ts --step remove          # delete every company not in DEMO_SLUGS
 *        (add --slug x to also delete demo company x, when a stopped run left it half-made)
 *   pnpm exec tsx scripts/seed-demo.ts --step company --slug qa-flow-test-repairs [--resume yes]  (one per
 *        process; --resume yes adds the rest of a company a stopped run left half-made; the
 *        three can run side by side, each takes about a minute per ticket against a far-away database)
 *   pnpm exec tsx scripts/seed-demo.ts --step finish          # plans, credits, assistant, calls, history
 *
 * Every step can be run again: a company that exists is skipped, a plan that exists is kept.
 * The target is whatever DATABASE_URL / DIRECT_DATABASE_URL are set to: set them in the terminal.
 */
import './seed-quiet-mail';
import './load-env';
import { eq, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { businesses, subscriptions } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { listPlans, startSubscription } from '@/server/services/billing';
import { dispatchPending } from '@/server/services/events';
import { makePlatformContext } from '@/server/services/tenancy';
import { args, run } from './cli';
import { createPlatformAdmin } from './create-platform-admin';
import { COMPANIES } from './seed';
import { seedCompany, type CompanySpec } from './seed-company';
import { laptopCentreJobs } from './seed-data/laptop-centre';
import { QA_FLOW_JOBS } from './seed-data/qa-flow';
import { seedHistory } from './seed-history';
import { SPEC as LAPTOP_CENTRE, setupLaptopCentre } from './seed-laptop-centre';
import { seedVoice } from './seed-voice';

const OWNER = 'admin@cuezone.ubnhb';
const mail = (who: string) => `sirfan.salam+${who}@gmail.com`;

const QA_FLOW: CompanySpec = {
  name: 'QA Flow Test Repairs',
  slug: 'qa-flow-test-repairs',
  ticketPrefix: 'QAF',
  timezone: 'Asia/Dubai',
  currency: 'AED',
  defaultCountry: 'AE',
  template: 'electronics',
  logo: null,
  contact: {
    phone: '+971 4 555 0123',
    email: 'help@qaflowrepairs.example',
    address: 'Shop 5, Al Barsha Mall, Dubai',
  },
  team: [
    { local: 'admin', name: 'Client Admin QA', roleKey: 'admin', email: mail('clientadmin') },
    { local: 'manager', name: 'Manager QA', roleKey: 'manager', email: mail('manager') },
    { local: 'frontdesk', name: 'Frontdesk QA', roleKey: 'reception', email: mail('frontdesk') },
    { local: 'technician1', name: 'Technician QA', roleKey: 'technician', email: mail('technician') },
  ],
  jobs: QA_FLOW_JOBS,
  label: {
    name: 'Device sticker 50 × 30 mm',
    widthMm: 50,
    heightMm: 30,
    qrSizeMm: 24,
    fields: ['ticket_number', 'item_index', 'item_summary'],
    layout: { qrPosition: 'left', fontScale: 0.8, marginMm: 1.5 },
  },
};

const AUTOCARE = COMPANIES.find((c) => c.slug === 'autocare')!;
const SPECS: Record<string, CompanySpec> = {
  [QA_FLOW.slug]: QA_FLOW,
  // The five "Test Customer" tickets (real inbox) and a small spread over every step.
  [LAPTOP_CENTRE.slug]: { ...LAPTOP_CENTRE, jobs: laptopCentreJobs(0.4) },
  [AUTOCARE.slug]: AUTOCARE,
};
const DEMO_SLUGS = Object.keys(SPECS);

/** The assistant answers every day, all day, so the demo works at any hour. */
const ALWAYS_OPEN = (greeting = '') => ({
  enabled: true,
  languages: ['en', 'ar', 'hi'],
  greeting: { en: greeting, ar: '', hi: '' },
  hours: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '00:00', close: '23:59' })),
});

async function businessBySlug(slug: string) {
  const [row] = await withSystem((tx) =>
    tx
      .select({ id: businesses.id, settings: businesses.settings, sub: subscriptions.id })
      .from(businesses)
      .leftJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
      .where(eq(businesses.slug, slug)),
  );
  return row;
}

async function setVoice(slug: string, voice: ReturnType<typeof ALWAYS_OPEN>) {
  const row = await businessBySlug(slug);
  if (!row) return;
  await withSystem((tx) =>
    tx
      .update(businesses)
      .set({ settings: { ...(row.settings as object), voice } })
      .where(eq(businesses.id, row.id)),
  );
}

async function subscribe(ownerId: string, slug: string, planKey: string, trialDays: number) {
  const row = await businessBySlug(slug);
  if (!row || row.sub) return;
  const plan = (await listPlans()).find((p) => p.key === planKey);
  if (!plan) throw new Error(`plan ${planKey} missing (run db:migrate)`);
  // Band 4-7 staff: each demo team has four or five people.
  await startSubscription(makePlatformContext(ownerId), row.id, {
    planId: plan.id,
    bandId: plan.bands[1]!.id,
    trialDays,
  });
  process.stdout.write(`${slug}: ${planKey}${trialDays ? `, ${trialDays}-day trial` : ''}\n`);
}

/**
 * Deletes every company outside DEMO_SLUGS with all its rows, and sign-ins used only there. With `rebuild`,
 * deletes only that demo company (to make it again with `--step company`) and leaves every other company.
 */
async function removeOthers(rebuild?: string) {
  const url = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
  const db = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const result = await db.begin(async (tx) => {
      await tx`create temp table doomed on commit drop as
        select id, slug from businesses
        where ${rebuild ? tx`slug = ${rebuild}` : tx`not (slug = any(${DEMO_SLUGS}))`}`;
      const doomed = await tx<{ slug: string }[]>`select slug from doomed`;
      if (doomed.length === 0) return { slugs: [] as string[], users: 0 };
      await tx`create temp table doomed_users on commit drop as
        select distinct m.user_id as id from memberships m
        where m.business_id in (select id from doomed)
          and not exists (select 1 from memberships o
            where o.user_id = m.user_id and o.business_id not in (select id from doomed))`;
      // Append-only triggers and cross-table keys: replica mode skips both for this transaction.
      await tx`set local session_replication_role = replica`;
      const tables = await tx<{ table: string; column: string }[]>`
        select c.conrelid::regclass::text as table, a.attname as column
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
        where c.contype = 'f' and c.confrelid = 'public.businesses'::regclass`;
      for (const { table, column } of tables) {
        await tx.unsafe(`delete from ${table} where ${column} in (select id from doomed)`);
      }
      await tx`delete from storage.objects where split_part(name, '/', 1) in (select id::text from doomed)`;
      await tx`delete from businesses where id in (select id from doomed)`;
      await tx`set local session_replication_role = origin`;
      const users = await tx`delete from auth.users where id in (select id from doomed_users)`;
      return { slugs: doomed.map((d) => d.slug), users: users.count };
    });
    process.stdout.write(`removed ${result.slugs.join(', ') || 'nothing'}; ${result.users} sign-ins\n`);
  } finally {
    await db.end();
  }
}

async function ownerId(): Promise<string> {
  const [owner] = await withSystem((tx) =>
    tx.execute<{ id: string }>(sql`select id from auth.users where email = ${OWNER}`),
  );
  if (!owner) throw new Error(`The platform owner ${OWNER} is missing: run --step remove first.`);
  return owner.id;
}

run(async () => {
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (!password) throw new Error('SEED_DEFAULT_PASSWORD is not set.');
  const host = (process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? '').replace(/^.*@/, '');
  const a = args(['step', 'slug', 'resume']);
  process.stdout.write(`database ${host}, step ${a.step}\n`);

  if (a.step === 'remove') {
    process.stdout.write(`platform owner ${OWNER}: ${await createPlatformAdmin(OWNER, password)}\n`);
    await removeOthers(a.slug);
  } else if (a.step === 'company') {
    const spec = a.slug ? SPECS[a.slug] : undefined;
    if (!spec) throw new Error(`--slug must be one of ${DEMO_SLUGS.join(', ')}`);
    await seedCompany(spec, password, { resume: a.resume === 'yes' });
  } else if (a.step === 'finish') {
    const owner = await ownerId();
    await setupLaptopCentre(owner);
    await subscribe(owner, QA_FLOW.slug, 'premium', 14);
    await subscribe(owner, AUTOCARE.slug, 'standard', 0);
    await seedVoice(owner, [{ slug: LAPTOP_CENTRE.slug, calls: 48 }]);
    // seedVoice sets office hours; the demo needs the assistant open at any hour.
    await setVoice(LAPTOP_CENTRE.slug, ALWAYS_OPEN());
    await setVoice(
      QA_FLOW.slug,
      ALWAYS_OPEN('Hello, thank you for calling QA Flow Test Repairs. How can I help you?'),
    );
    await seedHistory({ [LAPTOP_CENTRE.slug]: 200, [AUTOCARE.slug]: 190, [QA_FLOW.slug]: 185 });
    // Nothing may wait in the shared outbox: the live app would email it through the real server.
    await dispatchPending();
    const [waiting] = await withSystem((tx) =>
      tx.execute<{ n: number }>(sql`select count(*)::int as n from events where dispatched_at is null`),
    );
    process.stdout.write(`events still waiting: ${waiting?.n}\n`);
  } else {
    throw new Error('--step must be remove, company or finish');
  }
});
