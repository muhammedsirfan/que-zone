import { compressImage } from '@/lib/compress-image';
import { STRINGS } from '@/shared/strings/en';
import { confirmUploadAction, requestUploadAction } from './photo-actions';

/** Compress, ask for a one-time URL, upload, confirm. Returns the first error message, if any. */
export async function uploadPhotos(
  ticketId: string,
  files: File[],
  maxLongEdge: number,
): Promise<string | undefined> {
  let failure: string | undefined;
  for (const file of files) {
    try {
      const { blob, width, height } = await compressImage(file, maxLongEdge);
      const request = await requestUploadAction({ ticketId, contentType: blob.type, sizeBytes: blob.size });
      if (!request.ok) {
        failure ??= request.error.message;
        continue;
      }
      const response = await fetch(request.data.uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': blob.type },
        body: blob,
      });
      if (!response.ok) {
        failure ??= STRINGS.errors.QZ_PHOTO_UPLOAD;
        continue;
      }
      const confirmed = await confirmUploadAction({ ticketId, path: request.data.path, width, height });
      if (!confirmed.ok) failure ??= confirmed.error.message;
    } catch {
      failure ??= STRINGS.errors.QZ_PHOTO_UPLOAD;
    }
  }
  return failure;
}
