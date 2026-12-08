import { and, eq, ilike, isNull, like, or } from 'drizzle-orm';
import { z } from 'zod';
import { customers } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { isUniqueViolation } from '@/server/lib/db-errors';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, scopeOf, type ActorContext } from '@/server/services/permissions';
import { getBusiness } from '@/server/services/tenancy';
import { toE164 } from '@/shared/domain/phone';
import { CustomerSchema, UpdateCustomerSchema } from '@/shared/schemas/customers';
import { STRINGS } from '@/shared/strings/en';

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  preferredLanguage: 'en' | 'ar' | 'hi';
  recordingConsent: boolean;
}

const columns = {
  id: customers.id,
  fullName: customers.fullName,
  phone: customers.phoneE164,
  email: customers.email,
  preferredLanguage: customers.preferredLanguage,
  recordingConsent: customers.recordingConsent,
};

const visible = (actor: ActorContext) =>
  and(eq(customers.businessId, actor.businessId), isNull(customers.deletedAt));

/** The customer list and search are for roles that see all customers (PLAN Q12). */
function assertSeesAll(actor: ActorContext) {
  if (scopeOf(actor, 'customer.read') !== 'all') throw new ForbiddenError();
}

async function normalisePhone(actor: ActorContext, input: string): Promise<string> {
  const phone = toE164(input, (await getBusiness(actor)).defaultCountry);
  if (!phone) {
    throw new ValidationError(undefined, 'QZ_INVALID_PHONE', STRINGS.errors.QZ_INVALID_PHONE);
  }
  return phone;
}

function duplicateAsConflict(error: unknown): never {
  if (isUniqueViolation(error, 'customers_business_phone')) {
    // A new error on purpose: the database error text contains the phone number.
    throw new ConflictError('QZ_DUPLICATE_PHONE', STRINGS.errors.QZ_DUPLICATE_PHONE);
  }
  throw error;
}

export async function createCustomer(actor: ActorContext, raw: unknown): Promise<Customer> {
  const { phone, ...input } = CustomerSchema.parse(raw);
  assertCan(actor, 'customer.create');
  return withActor(actor, async (tx) => {
    const phoneE164 = await normalisePhone(actor, phone);
    const [row] = await tx
      .insert(customers)
      .values({
        ...input,
        phoneE164,
        businessId: actor.businessId,
        createdBy: actor.userId,
        recordingConsentAt: input.recordingConsent ? new Date() : null,
      })
      .returning(columns)
      .catch(duplicateAsConflict);
    if (!row) throw new Error('Insert returned no row');
    await audit.record(tx, actor, 'customer.create', 'customer', row.id, undefined, { ...input, phoneE164 });
    await events.emit(tx, actor, 'customer.created', 'customer', row.id, { customerId: row.id });
    return row;
  });
}

export async function getCustomer(actor: ActorContext, id: string): Promise<Customer> {
  if (!scopeOf(actor, 'customer.read')) throw new ForbiddenError();
  if (!z.uuid().safeParse(id).success) throw new NotFoundError();
  const [row] = await withActor(actor, (tx) =>
    tx
      .select(columns)
      .from(customers)
      .where(and(eq(customers.id, id), visible(actor))),
  );
  if (!row) throw new NotFoundError();
  return row;
}

export async function updateCustomer(actor: ActorContext, raw: unknown): Promise<Customer> {
  const { id, phone, ...input } = UpdateCustomerSchema.parse(raw);
  assertCan(actor, 'customer.update');
  return withActor(actor, async (tx) => {
    const before = await getCustomer(actor, id);
    const phoneE164 = await normalisePhone(actor, phone);
    const consentChanged = input.recordingConsent !== before.recordingConsent;
    const [row] = await tx
      .update(customers)
      .set({
        ...input,
        email: input.email ?? null,
        phoneE164,
        ...(consentChanged ? { recordingConsentAt: input.recordingConsent ? new Date() : null } : {}),
      })
      .where(and(eq(customers.id, id), visible(actor)))
      .returning(columns)
      .catch(duplicateAsConflict);
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, 'customer.update', 'customer', id, { ...before }, { ...row });
    await events.emit(tx, actor, 'customer.updated', 'customer', id, { customerId: id });
    return row;
  });
}

export async function findByPhone(actor: ActorContext, input: string): Promise<Customer | null> {
  assertSeesAll(actor);
  return withActor(actor, async (tx) => {
    const phone = await normalisePhone(actor, input);
    const [row] = await tx
      .select(columns)
      .from(customers)
      .where(and(eq(customers.phoneE164, phone), visible(actor)));
    return row ?? null;
  });
}

export async function searchCustomers(
  actor: ActorContext,
  options: { q?: string } = {},
): Promise<Customer[]> {
  assertSeesAll(actor);
  const q = options.q?.trim() ?? '';
  const digits = q.replace(/\D/g, '').replace(/^0+/, '');
  const escaped = q.replace(/[\\%_]/g, '\\$&');
  const match = q
    ? or(
        ilike(customers.fullName, `%${escaped}%`),
        digits.length >= 4 ? like(customers.phoneE164, `%${digits}%`) : undefined,
      )
    : undefined;
  return withActor(actor, (tx) =>
    tx
      .select(columns)
      .from(customers)
      .where(and(visible(actor), match))
      .orderBy(customers.fullName)
      .limit(50),
  );
}
