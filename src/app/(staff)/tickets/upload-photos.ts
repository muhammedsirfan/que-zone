import { compressImage } from '@/lib/compress-image';
import { STRINGS } from '@/shared/strings/en';
import { confirmUploadAction, requestUploadAction } from './photo-actions';

type Kind = 'intake' | 'signature';

/** Ask for a one-time URL, upload, confirm. Returns the error message, if any. */
async function uploadBlob(
  ticketId: string,
  blob: Blob,
  kind: Kind,
  size: { width?: number; height?: number } = {},
): Promise<string | undefined> {
  const request = await requestUploadAction({ ticketId, kind, contentType: blob.type, sizeBytes: blob.size });
  if (!request.ok) return request.error.message;
  const response = await fetch(request.data.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': blob.type },
    body: blob,
  });
  if (!response.ok) return STRINGS.errors.QZ_PHOTO_UPLOAD;
  const confirmed = await confirmUploadAction({ ticketId, kind, path: request.data.path, ...size });
  return confirmed.ok ? undefined : confirmed.error.message;
}

/** Compress and upload each photo. Returns the first error message, if any. */
export async function uploadPhotos(
  ticketId: string,
  files: File[],
  maxLongEdge: number,
): Promise<string | undefined> {
  let failure: string | undefined;
  for (const file of files) {
    try {
      const { blob, width, height } = await compressImage(file, maxLongEdge);
      failure ??= await uploadBlob(ticketId, blob, 'intake', { width, height });
    } catch {
      failure ??= STRINGS.errors.QZ_PHOTO_UPLOAD;
    }
  }
  return failure;
}

/** The signature pad's PNG, uploaded as it is (PLAN Q76). */
export async function uploadSignature(ticketId: string, png: Blob): Promise<string | undefined> {
  try {
    return await uploadBlob(ticketId, png, 'signature');
  } catch {
    return STRINGS.errors.QZ_PHOTO_UPLOAD;
  }
}
