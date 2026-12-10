import jsQR from 'jsqr';
import { ValidationError } from '@/server/lib/errors';
import { qrPixels } from '@/shared/labels/qr';
import { STRINGS } from '@/shared/strings/en';

/**
 * Refuses a QR-with-logo design that a scanner could not read (Q95). Decodes the worst case: the logo
 * square left blank, which is all a logo can hide.
 */
export function assertQrReadable(url: string): void {
  const { data, width, height } = qrPixels(url, { logo: true });
  if (jsQR(data, width, height)?.data !== url) {
    throw new ValidationError(undefined, 'QZ_QR_UNREADABLE', STRINGS.errors.QZ_QR_UNREADABLE);
  }
}
