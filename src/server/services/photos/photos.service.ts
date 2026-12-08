import { randomUUID } from 'node:crypto';
import { and, count, eq, isNull } from 'drizzle-orm';
import { ticketPhotos } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { isUniqueViolation } from '@/server/lib/db-errors';
import { ConflictError, ValidationError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { getStorage } from '@/server/services/storage';
import { getBusiness, type Business } from '@/server/services/tenancy';
import { ConfirmUploadSchema, RequestUploadSchema } from '@/shared/schemas/photos';
import { STRINGS } from '@/shared/strings/en';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

type PhotoError =
  'QZ_PHOTO_TYPE' | 'QZ_PHOTO_SIZE' | 'QZ_PHOTO_LIMIT' | 'QZ_PHOTOS_DISABLED' | 'QZ_PHOTO_UPLOAD';

function reject(code: PhotoError): never {
  throw new ValidationError(undefined, code, STRINGS.errors[code]);
}

function checkFile(business: Business, contentType: string, sizeBytes: number) {
  const { allowedTypes, maxUploadBytes } = business.settings.photo;
  if (!allowedTypes.includes(contentType) || !EXTENSIONS[contentType]) reject('QZ_PHOTO_TYPE');
  if (sizeBytes <= 0 || sizeBytes > maxUploadBytes) reject('QZ_PHOTO_SIZE');
}

async function checkLimit(tx: Tx, actor: ActorContext, ticketId: string, business: Business) {
  const [row] = await tx
    .select({ n: count() })
    .from(ticketPhotos)
    .where(
      and(
        eq(ticketPhotos.businessId, actor.businessId),
        eq(ticketPhotos.ticketId, ticketId),
        isNull(ticketPhotos.deletedAt),
      ),
    );
  if ((row?.n ?? 0) >= business.settings.photo.maxPerTicket) reject('QZ_PHOTO_LIMIT');
}

/** Step 1: the server picks the path and returns a one-time upload URL; the browser uploads directly. */
export async function requestUpload(
  actor: ActorContext,
  raw: unknown,
): Promise<{ uploadUrl: string; token: string; path: string }> {
  const input = RequestUploadSchema.parse(raw);
  await assertCanOnTicket(actor, 'photo.upload', input.ticketId);
  const business = await getBusiness(actor);
  if (!business.featureFlags.photoUpload) reject('QZ_PHOTOS_DISABLED');
  checkFile(business, input.contentType, input.sizeBytes);
  await withActor(actor, (tx) => checkLimit(tx, actor, input.ticketId, business));

  const path = `${actor.businessId}/${input.ticketId}/${randomUUID()}.${EXTENSIONS[input.contentType]}`;
  return { path, ...(await getStorage().createSignedUpload(path)) };
}

/** Step 2: trusts nothing from the browser; checks the stored object before recording it. */
export async function confirmUpload(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = ConfirmUploadSchema.parse(raw);
  await assertCanOnTicket(actor, 'photo.upload', input.ticketId);
  const expected = new RegExp(`^${actor.businessId}/${input.ticketId}/${UUID}\\.(jpg|png|webp)$`);
  if (!expected.test(input.path)) reject('QZ_PHOTO_UPLOAD');

  const storage = getStorage();
  const object = await storage.stat(input.path);
  if (!object) reject('QZ_PHOTO_UPLOAD');
  const business = await getBusiness(actor);

  return withActor(actor, async (tx) => {
    try {
      checkFile(business, object.contentType, object.sizeBytes);
      await checkLimit(tx, actor, input.ticketId, business);
    } catch (error) {
      await storage.remove(input.path);
      throw error;
    }
    const [row] = await tx
      .insert(ticketPhotos)
      .values({
        businessId: actor.businessId,
        ticketId: input.ticketId,
        kind: input.kind,
        storagePath: input.path,
        contentType: object.contentType,
        sizeBytes: object.sizeBytes,
        width: input.width,
        height: input.height,
        createdBy: actor.userId,
      })
      .returning({ id: ticketPhotos.id })
      .catch((error: unknown) => {
        if (isUniqueViolation(error, 'ticket_photos_storage_path_unique')) throw new ConflictError();
        throw error;
      });
    if (!row) throw new Error('Insert returned no row');
    await audit.record(tx, actor, 'photo.add', 'ticket', input.ticketId, undefined, { photoId: row.id });
    await events.emit(tx, actor, 'photo.added', 'ticket', input.ticketId, { photoId: row.id });
    return row;
  });
}

export interface Photo {
  id: string;
  url: string;
  createdAt: Date;
  createdBy: string | null;
}

export async function listPhotos(actor: ActorContext, ticketId: string): Promise<Photo[]> {
  await assertCanOnTicket(actor, 'ticket.read', ticketId);
  const rows = await withActor(actor, (tx) =>
    tx
      .select()
      .from(ticketPhotos)
      .where(
        and(
          eq(ticketPhotos.businessId, actor.businessId),
          eq(ticketPhotos.ticketId, ticketId),
          isNull(ticketPhotos.deletedAt),
        ),
      )
      .orderBy(ticketPhotos.createdAt),
  );
  const urls = await getStorage().getSignedViewUrls(
    rows.map((r) => r.storagePath),
    600,
  );
  return rows.map((r) => ({
    id: r.id,
    url: urls.get(r.storagePath) ?? '',
    createdAt: r.createdAt,
    createdBy: r.createdBy,
  }));
}
