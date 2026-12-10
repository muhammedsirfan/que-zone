import { randomBytes } from 'node:crypto';
import { and, asc, count, eq, like, sql } from 'drizzle-orm';
import { businesses, memberRoles, memberships, platformAuditLog, roles } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import { sendWelcome } from '@/server/services/notifications';
import { createAuthUser, deleteAuthUser, insertMembership, signInLink } from '@/server/services/users';
import { STRINGS } from '@/shared/strings/en';
import { CreateBusinessSchema } from '@/shared/schemas/platform';
import { startSubscriptionInTx } from '@/server/services/billing';
import { activeTypeKey } from './business-types.service';
import { provisionInTx } from './tenancy.service';

/**
 * The platform owner ("super admin"). It is a login with `app_metadata.platform_admin` and no
 * membership, so it has no business actor and the tenant tables are unreachable to it (PLAN Q1).
 * Only `makePlatformContext` creates one, and only the sign-in guard calls it.
 */
declare const platformBrand: unique symbol;
export interface PlatformContext {
  readonly userId: string;
  readonly [platformBrand]: true;
}
export const makePlatformContext = (userId: string): PlatformContext => ({ userId }) as PlatformContext;

/** Metadata flag that marks a login as the platform owner. */
export const PLATFORM_ADMIN_FLAG = 'platform_admin';

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'business';

const prefixFrom = (name: string) => {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, '');
  return letters.length >= 2 ? letters.slice(0, 3) : 'QZ';
};

/** A free slug: `acme`, then `acme-2`, `acme-3`, … */
async function freeSlug(base: string): Promise<string> {
  const taken = new Set(
    (
      await withSystem((tx) =>
        tx
          .select({ slug: businesses.slug })
          .from(businesses)
          .where(like(businesses.slug, `${base}%`)),
      )
    ).map((row) => row.slug),
  );
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

export interface CreatedBusiness {
  businessId: string;
  name: string;
  adminEmail: string;
  /** The "set your password" link, shown on screen to copy (M33). Never stored, logged or put in an event. */
  signInLink: string;
  /** Whether the welcome email went out (`logged` when no mail server is set up). */
  emailed: 'sent' | 'logged' | 'failed';
}

/**
 * Creates a business of the chosen type and its first admin. The login is made first so a duplicate
 * email fails before anything else; the business and membership then share one transaction.
 */
export async function createBusinessWithAdmin(
  _platform: PlatformContext,
  raw: unknown,
): Promise<CreatedBusiness> {
  const input = CreateBusinessSchema.parse(raw);
  // Only an active business type; checked before the login is made.
  const template = await activeTypeKey(input.businessTypeId);
  // Nobody knows this password: the admin chooses their own through the link (M33).
  const userId = await createAuthUser(input.adminEmail, randomBytes(24).toString('base64url'));
  try {
    const slug = await freeSlug(slugify(input.name));
    const { businessId } = await withSystem(async (tx) => {
      const { businessId } = await provisionInTx(tx, {
        name: input.name,
        slug,
        template,
        timezone: input.timezone,
        currency: input.currency,
        defaultCountry: input.defaultCountry,
        ticketPrefix: input.ticketPrefix ?? prefixFrom(input.name),
      });
      await insertMembership(tx, {
        businessId,
        userId,
        displayName: input.adminName,
        email: input.adminEmail,
        roleKey: 'admin',
        mustChangePassword: true,
      });
      await startSubscriptionInTx(
        tx,
        businessId,
        { planId: input.planId, bandId: input.bandId, trialDays: input.trialDays },
        { actorType: 'platform', actorUserId: _platform.userId },
      );
      return { businessId };
    });
    logger.info('business created', { businessId, businessType: template });
    const link = await signInLink(input.adminEmail);
    const emailed = await sendWelcome({
      to: input.adminEmail,
      adminName: input.adminName,
      businessName: input.name,
      link,
    });
    return { businessId, name: input.name, adminEmail: input.adminEmail, signInLink: link, emailed };
  } catch (error) {
    await deleteAuthUser(userId).catch(() => undefined);
    throw error;
  }
}

/** The company's first admin, and whether they still have to choose a password. */
export async function firstAdmin(
  businessId: string,
): Promise<{ email: string; name: string; pending: boolean } | null> {
  const [row] = await withSystem((tx) =>
    tx
      .select({
        email: memberships.email,
        name: memberships.displayName,
        pending: memberships.mustChangePassword,
      })
      .from(memberships)
      .innerJoin(
        memberRoles,
        and(eq(memberRoles.membershipId, memberships.id), eq(memberRoles.businessId, memberships.businessId)),
      )
      .innerJoin(roles, eq(roles.id, memberRoles.roleId))
      .where(and(eq(memberships.businessId, businessId), eq(roles.key, 'admin')))
      .orderBy(asc(memberships.createdAt))
      .limit(1),
  );
  return row && row.email ? { email: row.email, name: row.name, pending: row.pending } : null;
}

/**
 * A fresh "set your password" link for the first admin, while they have not chosen one (M33). Once they
 * have, a link would let the owner sign in as them, so it is refused. The old link stops working.
 */
export async function newSignInLink(
  platform: PlatformContext,
  businessId: string,
  options: { email: boolean },
): Promise<{ link: string; emailed: 'sent' | 'logged' | 'failed' | null }> {
  const admin = await firstAdmin(businessId);
  if (!admin) throw new NotFoundError();
  if (!admin.pending) throw new ConflictError('QZ_ALREADY_SET', STRINGS.errors.QZ_ALREADY_SET);
  const [business] = await withSystem((tx) =>
    tx.select({ name: businesses.name }).from(businesses).where(eq(businesses.id, businessId)),
  );
  if (!business) throw new NotFoundError();
  const link = await signInLink(admin.email);
  const emailed = options.email
    ? await sendWelcome({ to: admin.email, adminName: admin.name, businessName: business.name, link })
    : null;
  await withSystem((tx) =>
    tx.insert(platformAuditLog).values({
      actorUserId: platform.userId,
      action: 'business.signin_link',
      entityType: 'business',
      entityId: businessId,
      after: { emailed },
    }),
  );
  return { link, emailed };
}

export interface BusinessRow {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  staffCount: number;
  adminName: string | null;
  adminEmail: string | null;
}

/** Business names and their first admin. Never any ticket, customer or note. */
export async function listBusinesses(_platform: PlatformContext): Promise<BusinessRow[]> {
  return withSystem(async (tx) => {
    const rows = await tx
      .select({
        id: businesses.id,
        name: businesses.name,
        slug: businesses.slug,
        createdAt: businesses.createdAt,
        // Table name written out: Drizzle drops it from a column in a one-table select.
        staffCount: sql<number>`(select count(*)::int from memberships m where m.business_id = businesses.id)`,
      })
      .from(businesses)
      .orderBy(sql`${businesses.createdAt} desc`);
    const admins = await tx
      .select({
        businessId: memberships.businessId,
        name: memberships.displayName,
        email: memberships.email,
        createdAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(memberRoles, eq(memberRoles.membershipId, memberships.id))
      .innerJoin(roles, eq(roles.id, memberRoles.roleId))
      .where(eq(roles.key, 'admin'))
      .orderBy(memberships.createdAt);
    const first = new Map<string, (typeof admins)[number]>();
    for (const admin of admins) if (!first.has(admin.businessId)) first.set(admin.businessId, admin);
    return rows.map((row) => ({
      ...row,
      adminName: first.get(row.id)?.name ?? null,
      adminEmail: first.get(row.id)?.email ?? null,
    }));
  });
}

/** Counts shown at the top of the platform screen. */
export async function countBusinesses(_platform: PlatformContext): Promise<number> {
  const [row] = await withSystem((tx) => tx.select({ n: count() }).from(businesses));
  return row?.n ?? 0;
}
