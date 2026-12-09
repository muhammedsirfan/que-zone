import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('accepts paths on this site', () => {
    expect(safeNext('/s/aAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(
      '/s/aAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    );
    expect(safeNext('/tickets?q=QZ-1')).toBe('/tickets?q=QZ-1');
  });

  it('refuses other sites and odd values', () => {
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      'evil',
      '',
      '/a b',
      '/"x',
      3,
      null,
    ]) {
      expect(safeNext(bad)).toBeNull();
    }
  });
});
