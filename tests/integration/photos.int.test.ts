import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import { getEnv } from '@/server/env';
import { confirmUpload, listPhotos, requestUpload } from '@/server/services/photos';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

let reception: TestUser;
let technician: TestUser;
let ticketId: string;
let otherTicketId: string;

beforeAll(async () => {
  const businessId = await makeBusiness();
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  ticketId = (await makeTicket(businessId)).id;
  otherTicketId = (await makeTicket(businessId)).id;
});

/** The same call the browser makes: publishable key, no session, one-time token. */
async function upload(path: string, token: string, body: Buffer, contentType: string) {
  const env = getEnv();
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.storage
    .from('ticket-photos')
    .uploadToSignedUrl(path, token, new Blob([new Uint8Array(body)], { type: contentType }), { contentType });
  return error;
}

const request = (extra: Record<string, unknown> = {}) => ({
  ticketId,
  kind: 'intake',
  contentType: 'image/jpeg',
  sizeBytes: 100,
  ...extra,
});

describe('photos', () => {
  it('uploads with a one-time token and returns a working signed URL', async () => {
    const ticket = await requestUpload(reception.actor, request());
    expect(await upload(ticket.path, ticket.token, Buffer.from('fake-jpeg'), 'image/jpeg')).toBeNull();
    await confirmUpload(reception.actor, { ticketId, kind: 'intake', path: ticket.path });

    const [photo, ...rest] = await listPhotos(reception.actor, ticketId);
    expect(rest).toEqual([]);
    const response = await fetch(photo!.url);
    expect(await response.text()).toBe('fake-jpeg');
    await expect(
      confirmUpload(reception.actor, { ticketId, kind: 'intake', path: ticket.path }),
    ).rejects.toMatchObject({ code: 'QZ_CONFLICT' });
  });

  it('rejects wrong types and sizes before issuing an upload URL', async () => {
    await expect(
      requestUpload(reception.actor, request({ contentType: 'application/pdf' })),
    ).rejects.toMatchObject({ code: 'QZ_PHOTO_TYPE' });
    await expect(requestUpload(reception.actor, request({ sizeBytes: 50_000_000 }))).rejects.toMatchObject({
      code: 'QZ_PHOTO_SIZE',
    });
  });

  it('records nothing for a missing object or a path belonging elsewhere', async () => {
    const missing = `${reception.actor.businessId}/${ticketId}/${randomUUID()}.jpg`;
    const elsewhere = `${reception.actor.businessId}/${otherTicketId}/${randomUUID()}.jpg`;
    for (const path of [missing, elsewhere]) {
      await expect(confirmUpload(reception.actor, { ticketId, kind: 'intake', path })).rejects.toMatchObject({
        code: 'QZ_PHOTO_UPLOAD',
      });
    }
  });

  it('refuses a technician who is not assigned', async () => {
    await expect(requestUpload(technician.actor, request())).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(listPhotos(technician.actor, ticketId)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});
