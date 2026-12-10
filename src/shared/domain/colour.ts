export const DEFAULT_BRAND_COLOUR = '#0a7d5a';

const HEX = /^#[0-9a-f]{6}$/i;

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/**
 * A brand colour carries white button text and is used for links on white, so it needs a contrast of at
 * least 4.5 to 1 with white.
 */
export function isReadableOnWhite(hex: string): boolean {
  return HEX.test(hex) && 1.05 / (luminance(hex) + 0.05) >= 4.5;
}

/** The colour to draw with: the business's own, or the default if theirs cannot be read. */
export function brandColour(stored: string): string {
  return isReadableOnWhite(stored) ? stored : DEFAULT_BRAND_COLOUR;
}
