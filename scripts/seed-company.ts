/**
 * DEVELOPMENT seed: one demo company with a full team and tickets at every step. Everything goes
 * through the real services, as the person who would do it, so each role's permissions are exercised
 * exactly as in daily use. Only the timestamps are moved afterwards (seed-backdate.ts).
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { asc, eq, sql } from 'drizzle-orm';
import { businesses, tickets } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { setDefaultPreset, setServiceTypePreset, upsertPreset } from '@/server/services/labels';
import type { LabelLayout } from '@/shared/schemas/labels';
import { addNote } from '@/server/services/notes';
import {
  createEstimate,
  recordApproval,
  listRecords,
  recordHandover,
  setHandoverCheck,
  recordInspection,
  recordRepair,
  recordTestResult,
} from '@/server/services/records';
import { provisionBusiness, uploadLogo } from '@/server/services/tenancy';
import { assignTechnician, createTicket, getTicket, listServiceTypes } from '@/server/services/tickets';
import { loadSession } from '@/server/services/users';
import { setHold, transition } from '@/server/services/workflow';
import type { LabelField, TemplateKey } from '@/shared/domain/enums';
import { BrandingSchema } from '@/shared/schemas/tenancy';
import { backdateTickets, type Backdate } from './seed-backdate';
import { createStaff } from './staff';

export type Stop =
  | 'intake'
  | 'inspection'
  | 'estimate'
  | 'approval'
  | 'repair'
  | 'testing'
  | 'ready'
  | 'collected'
  | 'declined'
  | 'cancelled';

export interface Job {
  customer: string;
  phone: string;
  email?: string;
  item: [type: string, brand: string, model: string];
  identifier?: string;
  accessories?: string[];
  problem: string;
  /** More items on the same ticket (M15). */
  extraItems?: {
    item: [type: string, brand: string, model: string];
    identifier?: string;
    accessories?: string[];
    problem?: string;
  }[];
  tech: 1 | 2 | null;
  stop: Stop;
  /** Days from today; negative means overdue. */
  due?: number;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  hold?: 'waiting_parts' | 'waiting_customer';
  /** Failed a test once and went back to repair. */
  retest?: boolean;
  note?: string;
  /** A note the customer can read on the tracking page. */
  publicNote?: string;
  amount?: string;
  customFields?: Record<string, unknown>;
  /** When the ticket was opened, in days before today. Defaults by step. */
  ageDays?: number;
  /** How many days its history runs. Defaults by step. */
  spanDays?: number;
}

export interface Person {
  local: string;
  name: string;
  roleKey: 'admin' | 'manager' | 'reception' | 'technician';
  /** A real address to sign in with; defaults to `{local}@{slug}.test`. */
  email?: string;
}

export interface CompanySpec {
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  defaultCountry: string;
  ticketPrefix: string;
  template: TemplateKey;
  /** File name in seed-assets without `.png`; defaults to the slug. `null`: no logo. */
  logo?: string | null;
  /** Leave out to keep the default Cue green. */
  color?: string;
  contact: { phone: string; email: string; address: string; website?: string };
  team: readonly Person[];
  jobs: Job[];
  label: {
    name: string;
    widthMm: number;
    heightMm: number;
    qrSizeMm: number;
    fields: LabelField[];
    layout?: Partial<LabelLayout>;
  };
}

/** 60% as a part, the rest as labour. Whole amounts only, as the seed data has. */
function splitPrice(amount: string) {
  const total = Number(amount);
  const part = Math.floor(total * 0.6);
  return [
    { kind: 'part' as const, description: 'Replacement part', quantity: '1', unitPrice: String(part) },
    { kind: 'labour' as const, description: 'Repair work', quantity: '1', unitPrice: String(total - part) },
  ];
}

const ORDER: Stop[] = ['intake', 'inspection', 'estimate', 'approval', 'repair', 'testing', 'ready'];
const CLOSED = new Set<Stop>(['collected', 'declined', 'cancelled']);

/** A repeatable spread: the same seed always gives the same company. */
function spread(index: number, min: number, max: number): number {
  const x = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  return min + Math.floor((x - Math.floor(x)) * (max - min + 1));
}

/** How long ago the ticket was opened and how long its history runs. */
function timing(job: Job, index: number): { ageDays: number; spanDays: number } {
  const steps = CLOSED.has(job.stop) ? ORDER.length : ORDER.indexOf(job.stop) + 1;
  const ageDays = job.ageDays ?? (CLOSED.has(job.stop) ? spread(index, 6, 178) : spread(index, 0, 3) + steps);
  if (job.spanDays !== undefined) return { ageDays, spanDays: job.spanDays };
  if (job.stop === 'cancelled') return { ageDays, spanDays: Math.min(1, ageDays * 0.5) };
  const spanDays = CLOSED.has(job.stop) ? Math.min(ageDays - 0.5, spread(index + 7, 2, 9)) : ageDays * 0.85;
  return { ageDays, spanDays: Math.max(spanDays, 0.05) };
}

const localNow = () => new Date().toISOString().slice(0, 16);
/**
 * A date `days` from today in the company's time zone. Intake compares a due date with the company's own
 * today, so a UTC date is a day behind in the evening (UTC) for a company east of UTC and is refused.
 */
const dayOffset = (days: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(Date.now() + days * 86_400_000));

const emailOf = (person: Person, slug: string) => person.email ?? `${person.local}@${slug}.test`;

/**
 * `resume`: the company exists from a run that stopped. Its tickets are taken as the first planned jobs
 * (they are made oldest first, and a run stops before a ticket is made or after it is done), and the
 * rest are added. Branding, labels and staff are kept.
 */
export async function seedCompany(
  spec: CompanySpec,
  password: string,
  options: { resume?: boolean } = {},
): Promise<void> {
  const existing = await withSystem((tx) =>
    tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, spec.slug)),
  );
  if (existing.length > 0 && !options.resume)
    return void process.stdout.write(`${spec.slug}: already seeded, skipped\n`);
  const resuming = existing.length > 0;

  const businessId = resuming ? existing[0]!.id : (await provisionBusiness(spec)).businessId;
  const sessions = new Map<string, NonNullable<Awaited<ReturnType<typeof loadSession>>>>();
  const ids: Record<string, string> = {};
  for (const person of spec.team) {
    if (resuming) {
      const [user] = await withSystem((tx) =>
        tx.execute<{ id: string }>(
          sql`select id from auth.users where email = ${emailOf(person, spec.slug)}`,
        ),
      );
      if (!user) throw new Error(`${spec.slug}: no login ${emailOf(person, spec.slug)} to resume with`);
      ids[person.local] = user.id;
    } else {
      ids[person.local] = await createStaff({
        businessId,
        email: emailOf(person, spec.slug),
        displayName: person.name,
        roleKey: person.roleKey,
        mustChangePassword: false,
        password,
      });
    }
    const session = await loadSession(ids[person.local]!, randomUUID());
    if (session) sessions.set(person.local, session);
  }
  const as = (local: string) => {
    const session = sessions.get(local);
    if (!session) throw new Error(`No session for ${local}`);
    return session.actor;
  };
  const admin = as('admin');
  const front = as('frontdesk');
  const manager = as('manager');

  if (!resuming) {
    // Branding: colour and contact through the stored branding, logo through the real upload.
    await withSystem(async (tx) => {
      const [row] = await tx
        .select({ branding: businesses.branding })
        .from(businesses)
        .where(eq(businesses.id, businessId));
      const branding = BrandingSchema.parse(row?.branding);
      await tx
        .update(businesses)
        .set({
          branding: {
            ...branding,
            colors: spec.color ? { primary: spec.color } : branding.colors,
            contact: spec.contact,
          },
        })
        .where(eq(businesses.id, businessId));
    });
    if (spec.logo !== null) {
      const logo = await readFile(
        path.join(import.meta.dirname, 'seed-assets', `${spec.logo ?? spec.slug}.png`),
      );
      await uploadLogo(admin, new Uint8Array(logo));
    }
  }

  const [serviceType] = await listServiceTypes(front);
  if (!serviceType) throw new Error('The template has no service type');
  if (!resuming) {
    const preset = await upsertPreset(admin, spec.label);
    await setServiceTypePreset(admin, { serviceTypeId: serviceType.id, labelPresetId: preset.id });
    await setDefaultPreset(admin, preset.id);
  }

  // Oldest first, so ticket numbers rise with time as they would in real life.
  const planned = spec.jobs.map((job, index) => ({ job, ...timing(job, index) }));
  planned.sort((a, b) => b.ageDays - a.ageDays);

  const customerIds = new Map<string, string>();
  const dates: Backdate[] = [];
  const made = resuming
    ? await withSystem((tx) =>
        tx
          .select({ id: tickets.id, customerId: tickets.customerId })
          .from(tickets)
          .where(eq(tickets.businessId, businessId))
          .orderBy(asc(tickets.createdAt)),
      )
    : [];
  if (made.length > planned.length) throw new Error(`${spec.slug}: more tickets than planned jobs`);
  made.forEach((ticket, i) => {
    const { job, ageDays, spanDays } = planned[i]!;
    if (ticket.customerId) customerIds.set(job.phone, ticket.customerId);
    dates.push({ ticketId: ticket.id, ageDays, spanDays });
  });
  if (resuming) process.stdout.write(`${spec.slug}: resuming after ${made.length} tickets\n`);
  for (const { job, ageDays, spanDays } of planned.slice(made.length)) {
    try {
      dates.push({ ticketId: await seedJob(job), ageDays, spanDays });
    } catch (error) {
      process.stderr.write(`${spec.slug}: failed on ${job.customer} (${job.stop})\n`);
      throw error;
    }
  }
  await backdateTickets(dates);

  async function seedJob(job: Job): Promise<string> {
    const tech = job.tech ? `technician${job.tech}` : null;
    const known = customerIds.get(job.phone);
    const due = job.due === undefined || CLOSED.has(job.stop) ? undefined : job.due;
    const created = await createTicket(front, {
      ...(known
        ? { customerId: known }
        : {
            fullName: job.customer,
            phone: job.phone,
            // Email is required (Q157); made-up addresses go to example.com, which never delivers.
            email: job.email ?? `${job.customer.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`,
          }),
      serviceTypeId: serviceType!.id,
      items: [
        { item: job.item, identifier: job.identifier, accessories: job.accessories, problem: job.problem },
        ...(job.extraItems ?? []),
      ].map((it) => ({
        itemType: it.item[0],
        brand: it.item[1],
        model: it.item[2],
        identifier: it.identifier,
        accessories: it.accessories ?? [],
        problem: it.problem,
      })),
      priority: job.priority ?? 'normal',
      // Intake refuses a date in the past; an overdue demo ticket gets its date just after (below).
      expectedDate: due === undefined || due < 0 ? undefined : dayOffset(due, spec.timezone),
      customFields: job.customFields,
    });
    const ticketId = created.id;
    if (due !== undefined && due < 0) {
      await withSystem((tx) =>
        tx
          .update(tickets)
          .set({ expectedDate: dayOffset(due, spec.timezone), version: sql`${tickets.version} + 1` })
          .where(eq(tickets.id, ticketId)),
      );
    }
    if (!known) {
      const { customerId } = await getTicket(front, ticketId);
      if (customerId) customerIds.set(job.phone, customerId);
    }
    // Reception cannot assign; the manager hands the ticket to a technician.
    if (tech) {
      const { version } = await getTicket(manager, ticketId);
      await assignTechnician(manager, { ticketId, technicianId: ids[tech], expectedVersion: version });
    }
    const stage = async (from: string, to: string, actor = front, reason?: string) => {
      await transition(actor, { ticketId, expectedFromStageKey: from, toStageKey: to, reason });
    };
    const asTech = tech ? as(tech) : manager;
    /** Every item is handed back before the ticket can close. */
    const tickAll = async (id: string) => {
      for (const item of (await listRecords(front, id)).handoverItems)
        await setHandoverCheck(front, { ticketId: id, itemId: item.id, checked: true });
    };

    if (job.note) await addNote(front, { ticketId, body: job.note, isInternal: true });
    if (job.publicNote) await addNote(front, { ticketId, body: job.publicNote, isInternal: false });

    const steps = CLOSED.has(job.stop) ? ORDER.length : ORDER.indexOf(job.stop) + 1;
    if (job.stop === 'cancelled') {
      await stage('intake', 'cancelled', front, 'Customer changed their mind');
      return ticketId;
    }
    if (steps > 1) await stage('intake', 'inspection');
    if (steps > 2) {
      await recordInspection(asTech, {
        ticketId,
        findings: `Checked "${job.problem.toLowerCase()}". Fault confirmed and a repair is possible.`,
      });
      await stage('inspection', 'estimate', asTech);
    }
    let estimateId = '';
    if (steps > 3) {
      estimateId = (
        await createEstimate(asTech, {
          ticketId,
          // The price is split into a part and the labour, so the screens show real lines and VAT.
          lines: splitPrice(job.amount ?? '150'),
          currency: spec.currency,
          notes: 'Parts and labour, 3 months warranty on the repair.',
        })
      ).id;
      await stage('estimate', 'approval', asTech);
    }
    if (steps > 4) {
      const declined = job.stop === 'declined';
      await recordApproval(front, {
        ticketId,
        estimateId,
        decision: declined ? 'rejected' : 'approved',
        decidedByName: job.customer,
        decidedAt: localNow(),
        then: { toStageKey: declined ? 'handover' : 'repair', expectedFromStageKey: 'approval' },
      });
    }
    if (job.stop === 'declined') {
      await tickAll(ticketId);
      await recordHandover(front, {
        ticketId,
        collectedByName: job.customer,
        collectedAt: localNow(),
        notes: 'Returned unrepaired.',
      });
      return ticketId;
    }
    // A ticket that failed a test must have reached testing once, even if it is back in repair now.
    if (steps > 5 || job.retest) {
      await recordRepair(asTech, { ticketId, notes: 'Replaced the faulty part and cleaned the unit.' });
      await stage('repair', 'testing', asTech);
    }
    if (job.retest) {
      await recordTestResult(asTech, {
        ticketId,
        outcome: 'failed',
        notes: 'The fault came back under load.',
        then: { toStageKey: 'repair', expectedFromStageKey: 'testing' },
      });
      await recordRepair(asTech, { ticketId, notes: 'Fitted a second part from another batch.' });
    }
    if (steps > 6) {
      await recordTestResult(asTech, {
        ticketId,
        outcome: 'passed',
        notes: 'All checks passed.',
        then: { toStageKey: 'handover', expectedFromStageKey: 'testing' },
      });
    }
    if (job.stop === 'collected') {
      await tickAll(ticketId);
      await recordHandover(front, { ticketId, collectedByName: job.customer, collectedAt: localNow() });
    }
    if (job.hold) {
      const { version } = await getTicket(front, ticketId);
      await setHold(front, {
        ticketId,
        reason: job.hold,
        note:
          job.hold === 'waiting_parts' ? 'Waiting for the supplier.' : 'Waiting for the customer to reply.',
        expectedVersion: version,
      });
    }
    return ticketId;
  }

  const logins = spec.team.map((p) => p.email ?? `${p.local}@${spec.slug}.test`).join(', ');
  process.stdout.write(`${spec.slug}: created with ${logins} and ${spec.jobs.length} tickets\n`);
}
