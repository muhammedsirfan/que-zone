import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { NotFoundError, ValidationError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { BRAND_BUCKET, getStorage } from '@/server/services/storage';
import { STRINGS } from '@/shared/strings/en';
import { BrandingSchema } from '@/shared/schemas/tenancy';
import { detectImageType } from './image-type';

export { detectImageType };

/** Logos appear in emails and PDFs, which take PNG and JPEG only. */
export const LOGO_MAX_BYTES = 1024 * 1024;

function invalid(): never {
  throw new ValidationError(undefined, 'QZ_LOGO_INVALID', STRINGS.errors.QZ_LOGO_INVALID);
}

/** Replaces the business's logo. The old file is removed after the new one is saved. */
export async function uploadLogo(actor: ActorContext, bytes: Uint8Array): Promise<void> {
  assertCan(actor, 'business.settings.manage');
  if (bytes.length === 0 || bytes.length > LOGO_MAX_BYTES) invalid();
  const type = detectImageType(bytes);
  if (!type) invalid();
  const path = `${actor.businessId}/logo-${randomUUID()}.${type}`;
  const storage = getStorage();
  await storage.uploadPublic(BRAND_BUCKET, path, bytes, type === 'png' ? 'image/png' : 'image/jpeg');
  const old = await setLogoPath(actor, path);
  if (old) await storage.removePublic(BRAND_BUCKET, old);
}

export async function removeLogo(actor: ActorContext): Promise<void> {
  assertCan(actor, 'business.settings.manage');
  const old = await setLogoPath(actor, undefined);
  if (old) await getStorage().removePublic(BRAND_BUCKET, old);
}

/** Returns the previous path. */
async function setLogoPath(actor: ActorContext, path: string | undefined): Promise<string | undefined> {
  return withActor(actor, async (tx) => {
    const where = eq(businesses.id, actor.businessId);
    const [row] = await tx
      .select({ branding: businesses.branding })
      .from(businesses)
      .where(where)
      .for('update');
    if (!row) throw new NotFoundError();
    const branding = BrandingSchema.parse(row.branding);
    await tx
      .update(businesses)
      .set({ branding: { ...branding, logoPath: path } })
      .where(where);
    await audit.record(
      tx,
      actor,
      'business.logo',
      'business',
      actor.businessId,
      { logoPath: branding.logoPath ?? null },
      { logoPath: path ?? null },
    );
    return branding.logoPath;
  });
}

/**
 * The uploaded logo's bytes, for PDFs. Only a logo in our own bucket is read: a logo address typed in
 * by the business is never fetched by the server.
 */
export async function getLogoImage(
  actor: ActorContext,
): Promise<{ bytes: Uint8Array; type: 'png' | 'jpg' } | null> {
  const [row] = await withActor(actor, (tx) =>
    tx.select({ branding: businesses.branding }).from(businesses).where(eq(businesses.id, actor.businessId)),
  );
  const path = row && BrandingSchema.safeParse(row.branding).data?.logoPath;
  if (!path || !path.startsWith(`${actor.businessId}/`)) return null;
  const bytes = await getStorage().downloadPublic(BRAND_BUCKET, path);
  const type = bytes && detectImageType(bytes);
  return bytes && type ? { bytes, type } : null;
}
