import QRCode from 'qrcode';

/** Blank modules around the code; scanners need them. */
export const QR_QUIET = 2;
/** The logo pad's width as a share of the code's width (Q95: at most 20 %). */
export const QR_LOGO_SHARE = 0.2;

export interface QrStyle {
  /** Dark colour, `#rrggbb`; checked readable when the preset is saved. */
  color: string;
  /** A logo in the middle of the code. Error correction goes up to H so the code survives it. */
  logo: boolean;
}

export const PLAIN_QR: QrStyle = { color: '#000000', logo: false };

export interface QrMatrix {
  size: number;
  isDark: (row: number, col: number) => boolean;
  /** The square left white for the logo, in modules, or null. */
  logoBox: { start: number; size: number } | null;
}

/** The QR modules for an address, with the logo square cleared when the style asks for a logo. */
export function qrMatrix(url: string, style: Pick<QrStyle, 'logo'>): QrMatrix {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: style.logo ? 'H' : 'M' });
  const size = modules.size;
  let logoBox: QrMatrix['logoBox'] = null;
  if (style.logo) {
    // Odd count of modules, centred, so the pad lines up with the grid on every side.
    let box = Math.floor(size * QR_LOGO_SHARE);
    if (box % 2 !== size % 2) box -= 1;
    logoBox = { start: (size - box) / 2, size: box };
  }
  const inLogo = (row: number, col: number) =>
    !!logoBox &&
    row >= logoBox.start &&
    row < logoBox.start + logoBox.size &&
    col >= logoBox.start &&
    col < logoBox.start + logoBox.size;
  return { size, logoBox, isDark: (row, col) => !inLogo(row, col) && !!modules.get(row, col) };
}

const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The QR as SVG markup, one rectangle per run of dark modules, so the browser label, the designer and
 * the receipt draw exactly what the PDF draws.
 */
export function qrSvg(url: string, style: QrStyle, logoUrl: string | null = null): string {
  const matrix = qrMatrix(url, { logo: style.logo && !!logoUrl });
  const total = matrix.size + 2 * QR_QUIET;
  let path = '';
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.isDark(row, col)) col++;
      path += `M${start + QR_QUIET} ${row + QR_QUIET}h${col - start}v1h${start - col}z`;
    }
  }
  const color = /^#[0-9a-f]{6}$/i.test(style.color) ? style.color : '#000000';
  let logo = '';
  if (matrix.logoBox && logoUrl) {
    const at = matrix.logoBox.start + QR_QUIET;
    const inset = 0.5;
    logo =
      `<image href="${escapeAttr(logoUrl)}" x="${at + inset}" y="${at + inset}" ` +
      `width="${matrix.logoBox.size - 2 * inset}" height="${matrix.logoBox.size - 2 * inset}" ` +
      `preserveAspectRatio="xMidYMid meet"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="#ffffff"/>` +
    `<path fill="${color}" d="${path}"/>${logo}</svg>`
  );
}

/**
 * The code drawn as pixels (4 per module) with the logo square left white: the worst a logo can do.
 * The caller decodes it to prove the code still reads (Q95).
 */
export function qrPixels(url: string, style: Pick<QrStyle, 'logo'>, scale = 4) {
  const matrix = qrMatrix(url, style);
  const side = (matrix.size + 2 * QR_QUIET) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (!matrix.isDark(row, col)) continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const at = (((row + QR_QUIET) * scale + y) * side + (col + QR_QUIET) * scale + x) * 4;
          data[at] = data[at + 1] = data[at + 2] = 0;
        }
      }
    }
  }
  return { data, width: side, height: side };
}
