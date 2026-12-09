/** DEVELOPMENT seed. The only place with sample data. */
import './load-env';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { DEFAULT_ROLES, provisionBusiness } from '@/server/services/tenancy';
import { addNote } from '@/server/services/notes';
import {
  createEstimate,
  recordApproval,
  recordHandover,
  recordInspection,
  recordRepair,
  recordTestResult,
} from '@/server/services/records';
import { assignTechnician, createTicket, getTicket, listServiceTypes } from '@/server/services/tickets';
import { setHold, transition } from '@/server/services/workflow';
import { loadSession } from '@/server/services/users';
import { run } from './cli';
import { createPlatformAdmin } from './create-platform-admin';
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

// ---------------------------------------------------------------------------------------------
// Showcase business: a laptop and phone repair centre with a full team and tickets at every step.
// Everything goes through the real services, as the person who would do it, so each role's
// permissions are exercised exactly as in daily use.
// ---------------------------------------------------------------------------------------------

const SHOWCASE = {
  name: 'Gulf Laptop Care',
  slug: 'laptops',
  timezone: 'Asia/Dubai',
  currency: 'AED',
  defaultCountry: 'AE',
  ticketPrefix: 'GLC',
  template: 'electronics' as const,
};

const SHOWCASE_TEAM = [
  { local: 'admin', name: 'Hana Rahman', roleKey: 'admin' },
  { local: 'manager', name: 'Omar Farouk', roleKey: 'manager' },
  { local: 'frontdesk', name: 'Sara Thomas', roleKey: 'reception' },
  { local: 'technician1', name: 'Arjun Menon', roleKey: 'technician' },
  { local: 'technician2', name: 'Lina Haddad', roleKey: 'technician' },
] as const;

type Stop =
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

interface Job {
  customer: string;
  phone: string;
  item: [type: string, brand: string, model: string];
  problem: string;
  tech: 1 | 2 | null;
  stop: Stop;
  /** Days from today; negative means overdue. */
  due?: number;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  hold?: 'waiting_parts' | 'waiting_customer';
  /** Failed a test once and went back to repair. */
  retest?: boolean;
  note?: string;
  amount?: string;
}

const JOBS: Job[] = [
  // New at the front desk
  {
    customer: 'Ahmed Al Mansoori',
    phone: '0502000001',
    item: ['Laptop', 'Dell', 'Latitude 5420'],
    problem: 'Does not power on after a power cut',
    tech: 1,
    stop: 'intake',
    due: 4,
    note: 'Customer needs it for work. Prefers a call, not a message.',
  },
  {
    customer: 'Priya Nair',
    phone: '0502000002',
    item: ['Phone', 'Samsung', 'Galaxy S23'],
    problem: 'Cracked screen, touch still works',
    tech: null,
    stop: 'intake',
    due: 3,
  },
  {
    customer: 'Khalid Saeed',
    phone: '0502000003',
    item: ['Laptop', 'HP', 'Pavilion 15'],
    problem: 'Very slow and the fan is loud',
    tech: 2,
    stop: 'intake',
    due: 5,
    priority: 'low',
  },
  {
    customer: 'Maryam Yusuf',
    phone: '0502000004',
    item: ['Tablet', 'Apple', 'iPad Air'],
    problem: 'Charging port is loose',
    tech: null,
    stop: 'intake',
    due: 2,
    priority: 'high',
  },
  // Being inspected
  {
    customer: 'John Mathew',
    phone: '0502000005',
    item: ['Laptop', 'Lenovo', 'ThinkPad T14'],
    problem: 'Battery drains in an hour',
    tech: 1,
    stop: 'inspection',
    due: 3,
  },
  {
    customer: 'Fatima Hassan',
    phone: '0502000006',
    item: ['Laptop', 'Apple', 'MacBook Air M1'],
    problem: 'Liquid spilled on the keyboard',
    tech: 2,
    stop: 'inspection',
    due: 1,
    priority: 'urgent',
    note: 'Powered off straight away, kept in rice for a day.',
  },
  {
    customer: 'Ravi Kumar',
    phone: '0502000007',
    item: ['Desktop', 'HP', 'Pavilion Tower'],
    problem: 'Restarts by itself during use',
    tech: 1,
    stop: 'inspection',
    due: 6,
  },
  {
    customer: 'Noor Al Hashimi',
    phone: '0502000008',
    item: ['Phone', 'Apple', 'iPhone 13'],
    problem: 'Battery swells and the back lifts',
    tech: 2,
    stop: 'inspection',
    due: -2,
    priority: 'high',
    hold: 'waiting_parts',
  },
  // Preparing the estimate
  {
    customer: 'Daniel George',
    phone: '0502000009',
    item: ['Laptop', 'Asus', 'ROG Strix G15'],
    problem: 'Screen flickers and goes black',
    tech: 2,
    stop: 'estimate',
    due: 2,
  },
  {
    customer: 'Aisha Khan',
    phone: '0502000010',
    item: ['Console', 'Sony', 'PlayStation 5'],
    problem: 'Overheats and shuts down',
    tech: 1,
    stop: 'estimate',
    due: 4,
  },
  {
    customer: 'Tariq Mahmoud',
    phone: '0502000011',
    item: ['Laptop', 'Acer', 'Aspire 5'],
    problem: 'Hinge broken on the left side',
    tech: 1,
    stop: 'estimate',
    due: -1,
    amount: '180',
  },
  // Waiting for the customer to approve
  {
    customer: 'Sneha Pillai',
    phone: '0502000012',
    item: ['Laptop', 'Dell', 'XPS 13'],
    problem: 'SSD not detected',
    tech: 2,
    stop: 'approval',
    due: 3,
    amount: '420',
    note: 'Sent the estimate on WhatsApp, waiting for a reply.',
  },
  {
    customer: 'Hamad Al Ketbi',
    phone: '0502000013',
    item: ['Phone', 'Google', 'Pixel 7'],
    problem: 'No sound from the speaker',
    tech: 1,
    stop: 'approval',
    due: 2,
    amount: '150',
  },
  {
    customer: 'Elena Petrova',
    phone: '0502000014',
    item: ['Laptop', 'Microsoft', 'Surface Pro 8'],
    problem: 'Screen has a dead strip',
    tech: 2,
    stop: 'approval',
    due: -3,
    amount: '950',
    hold: 'waiting_customer',
    priority: 'high',
  },
  {
    customer: 'Bilal Ahmed',
    phone: '0502000015',
    item: ['Tablet', 'Samsung', 'Galaxy Tab S8'],
    problem: 'Will not charge',
    tech: 1,
    stop: 'approval',
    due: 5,
    amount: '120',
  },
  // In repair
  {
    customer: 'Rashid Al Nuaimi',
    phone: '0502000016',
    item: ['Laptop', 'Lenovo', 'Legion 5'],
    problem: 'Keyboard keys not working',
    tech: 1,
    stop: 'repair',
    due: 1,
    amount: '260',
  },
  {
    customer: 'Meera Joseph',
    phone: '0502000017',
    item: ['Phone', 'Samsung', 'Galaxy S21'],
    problem: 'Water damage, will not turn on',
    tech: 2,
    stop: 'repair',
    due: 2,
    amount: '310',
  },
  {
    customer: 'Omar Siddiqui',
    phone: '0502000018',
    item: ['Laptop', 'HP', 'EliteBook 840'],
    problem: 'Motherboard replacement',
    tech: 2,
    stop: 'repair',
    due: -2,
    amount: '1100',
    hold: 'waiting_parts',
    priority: 'high',
    note: 'Board ordered from the supplier, due in 3 days.',
  },
  {
    customer: 'Zainab Ali',
    phone: '0502000019',
    item: ['Laptop', 'Dell', 'Inspiron 15'],
    problem: 'Battery replacement and fan clean',
    tech: 1,
    stop: 'repair',
    due: 2,
    amount: '240',
    retest: true,
    note: 'First test failed, battery drained fast. Replaced again.',
  },
  {
    customer: 'Vikram Shah',
    phone: '0502000020',
    item: ['Desktop', 'Dell', 'OptiPlex 7090'],
    problem: 'Power supply failure',
    tech: 2,
    stop: 'repair',
    due: 3,
    amount: '200',
  },
  // Quality check
  {
    customer: 'Lubna Farooq',
    phone: '0502000021',
    item: ['Laptop', 'Apple', 'MacBook Pro 14'],
    problem: 'Trackpad does not click',
    tech: 1,
    stop: 'testing',
    due: 1,
    amount: '480',
  },
  {
    customer: 'Sam Wilson',
    phone: '0502000022',
    item: ['Phone', 'Apple', 'iPhone 12'],
    problem: 'Screen replacement',
    tech: 2,
    stop: 'testing',
    due: 0,
    amount: '350',
  },
  {
    customer: 'Hessa Al Maktoum',
    phone: '0502000023',
    item: ['Tablet', 'Apple', 'iPad 9'],
    problem: 'Cracked glass',
    tech: 1,
    stop: 'testing',
    due: 1,
    amount: '280',
  },
  // Ready to collect
  {
    customer: 'Faisal Qureshi',
    phone: '0502000024',
    item: ['Laptop', 'Asus', 'Zenbook 14'],
    problem: 'Operating system reinstall',
    tech: 2,
    stop: 'ready',
    due: 0,
    amount: '90',
    note: 'Customer called, will collect this evening.',
  },
  {
    customer: 'Anita Desai',
    phone: '0502000025',
    item: ['Phone', 'OnePlus', '11'],
    problem: 'Charging port replacement',
    tech: 1,
    stop: 'ready',
    due: 0,
    amount: '130',
  },
  // Collected and closed
  {
    customer: 'Yousef Haddad',
    phone: '0502000026',
    item: ['Laptop', 'Lenovo', 'IdeaPad 3'],
    problem: 'Overheating',
    tech: 1,
    stop: 'collected',
    amount: '110',
  },
  {
    customer: 'Pooja Menon',
    phone: '0502000027',
    item: ['Phone', 'Samsung', 'Galaxy A54'],
    problem: 'Screen replacement',
    tech: 2,
    stop: 'collected',
    amount: '300',
  },
  {
    customer: 'Mansour Al Falasi',
    phone: '0502000028',
    item: ['Console', 'Microsoft', 'Xbox Series X'],
    problem: 'Disc drive not reading',
    tech: 1,
    stop: 'collected',
    amount: '220',
  },
  {
    customer: 'Grace Thomas',
    phone: '0502000029',
    item: ['Laptop', 'HP', 'Spectre x360'],
    problem: 'Hinge repair',
    tech: 2,
    stop: 'collected',
    amount: '260',
  },
  // Customer declined the estimate, item returned
  {
    customer: 'Ibrahim Nasser',
    phone: '0502000030',
    item: ['Laptop', 'Toshiba', 'Satellite C55'],
    problem: 'Dead motherboard on an old laptop',
    tech: 1,
    stop: 'declined',
    amount: '800',
    note: 'Customer decided it was not worth repairing.',
  },
  // Cancelled
  {
    customer: 'Reem Al Suwaidi',
    phone: '0502000031',
    item: ['Phone', 'Huawei', 'P30'],
    problem: 'Slow performance',
    tech: null,
    stop: 'cancelled',
  },
  // A returning customer: same phone as the first ticket
  {
    customer: 'Ahmed Al Mansoori',
    phone: '0502000001',
    item: ['Phone', 'Apple', 'iPhone 14'],
    problem: 'Back glass cracked',
    tech: 2,
    stop: 'inspection',
    due: 2,
  },
];

const localNow = () => new Date().toISOString().slice(0, 16);
const dayOffset = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function seedShowcase(password: string) {
  const existing = await withSystem((tx) =>
    tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, SHOWCASE.slug)),
  );
  if (existing.length > 0) return process.stdout.write(`${SHOWCASE.slug}: already seeded, skipped\n`);

  const { businessId } = await provisionBusiness(SHOWCASE);
  const sessions = {} as Record<string, Awaited<ReturnType<typeof loadSession>>>;
  const ids: Record<string, string> = {};
  for (const person of SHOWCASE_TEAM) {
    ids[person.local] = await createStaff({
      businessId,
      email: `${person.local}@${SHOWCASE.slug}.test`,
      displayName: person.name,
      roleKey: person.roleKey,
      mustChangePassword: false,
      password,
    });
    sessions[person.local] = await loadSession(ids[person.local]!, randomUUID());
  }
  const as = (local: string) => {
    const session = sessions[local];
    if (!session) throw new Error(`No session for ${local}`);
    return session.actor;
  };
  const front = as('frontdesk');
  const manager = as('manager');
  const techKey = (n: 1 | 2) => `technician${n}`;

  const [firstType] = await listServiceTypes(front);
  if (!firstType) throw new Error('The template has no service type');
  const serviceTypeId = firstType.id;

  const customerIds = new Map<string, string>();
  for (const job of JOBS) {
    try {
      await seedJob(job);
    } catch (error) {
      process.stderr.write(`Failed on ${job.customer} (${job.stop})
`);
      throw error;
    }
  }

  async function seedJob(job: Job) {
    const tech = job.tech ? techKey(job.tech) : null;
    // Some tickets stay unassigned on purpose.
    const known = customerIds.get(job.phone);
    const created = await createTicket(front, {
      ...(known ? { customerId: known } : { fullName: job.customer, phone: job.phone }),
      serviceTypeId,
      itemType: job.item[0],
      itemBrand: job.item[1],
      itemModel: job.item[2],
      problemDescription: job.problem,
      priority: job.priority ?? 'normal',
      expectedDate: job.due === undefined ? undefined : dayOffset(job.due),
    });
    const ticketId = created.id;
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

    if (job.note) await addNote(front, { ticketId, body: job.note, isInternal: true });

    // Steps are listed in order; `reached` says how far this ticket goes.
    const order: Stop[] = ['intake', 'inspection', 'estimate', 'approval', 'repair', 'testing', 'ready'];
    const reached = (stop: Stop) => {
      if (stop === 'collected' || stop === 'declined') return order.length;
      if (stop === 'cancelled') return 1;
      return order.indexOf(stop) + 1;
    };
    const steps = reached(job.stop);

    if (job.stop === 'cancelled') {
      await stage('intake', 'cancelled', front, 'Customer changed their mind');
      return;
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
          amount: job.amount ?? '150',
          currency: 'AED',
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
      await recordHandover(front, {
        ticketId,
        collectedByName: job.customer,
        collectedAt: localNow(),
        notes: 'Returned unrepaired.',
      });
      return;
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
        notes: 'Battery still drains quickly.',
        then: { toStageKey: 'repair', expectedFromStageKey: 'testing' },
      });
      await recordRepair(asTech, { ticketId, notes: 'Fitted a second battery from another batch.' });
    }
    if (steps > 6) {
      await recordTestResult(asTech, {
        ticketId,
        outcome: 'passed',
        notes: 'All checks passed, 2 hour stress test.',
        then: { toStageKey: 'handover', expectedFromStageKey: 'testing' },
      });
    }
    if (job.stop === 'collected') {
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
  }

  process.stdout.write(
    `${SHOWCASE.slug}: created with ${SHOWCASE_TEAM.map((p) => p.local).join('|')}@${SHOWCASE.slug}.test and ${JOBS.length} tickets\n`,
  );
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
  await seedShowcase(password);
  const platform = await createPlatformAdmin('super@platform.test', password);
  process.stdout.write(`platform owner super@platform.test: ${platform}\n`);
  process.stdout.write('Password: see SEED_DEFAULT_PASSWORD in .env.local\n');
});
