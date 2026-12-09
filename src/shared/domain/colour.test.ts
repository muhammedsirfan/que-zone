import { describe, expect, it } from 'vitest';
import { brandColour, DEFAULT_BRAND_COLOUR, isReadableOnWhite } from './colour';

describe('brand colour', () => {
  it('accepts colours that white text can be read on', () => {
    for (const colour of ['#1d4ed8', '#000000', '#b91c1c', '#0f766e']) {
      expect(isReadableOnWhite(colour), colour).toBe(true);
    }
  });

  it('refuses pale colours', () => {
    for (const colour of ['#ffffff', '#ffee00', '#93c5fd', '#9ca3af']) {
      expect(isReadableOnWhite(colour), colour).toBe(false);
    }
  });

  it('falls back to the default for a stored colour that cannot be used', () => {
    expect(brandColour('#0f766e')).toBe('#0f766e');
    expect(brandColour('#ffee00')).toBe(DEFAULT_BRAND_COLOUR);
    expect(brandColour('red; } body { display: none')).toBe(DEFAULT_BRAND_COLOUR);
  });
});
