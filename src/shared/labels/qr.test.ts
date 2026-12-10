import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { qrMatrix, qrPixels, qrSvg } from './qr';

const url = `https://app.example.test/s/${'x'.repeat(39)}`;

describe('branded QR (Q95)', () => {
  it('still decodes with the logo square cleared', () => {
    const { data, width, height } = qrPixels(url, { logo: true });
    expect(jsQR(data, width, height)?.data).toBe(url);
  });

  it('decodes without a logo', () => {
    const { data, width, height } = qrPixels(url, { logo: false });
    expect(jsQR(data, width, height)?.data).toBe(url);
  });

  it('keeps the logo at most 20% of the code width, centred', () => {
    const matrix = qrMatrix(url, { logo: true });
    expect(matrix.logoBox!.size / matrix.size).toBeLessThanOrEqual(0.2);
    expect(matrix.logoBox!.start * 2 + matrix.logoBox!.size).toBe(matrix.size);
  });

  it('draws the colour and the logo only when there is a logo', () => {
    expect(qrSvg(url, { color: '#123456', logo: true }, '/logo.png')).toContain('<image href="/logo.png"');
    expect(qrSvg(url, { color: '#123456', logo: true }, null)).not.toContain('<image');
    expect(qrSvg(url, { color: '#123456', logo: false })).toContain('fill="#123456"');
    expect(qrSvg(url, { color: 'red"/><script>', logo: false })).toContain('fill="#000000"');
  });
});
