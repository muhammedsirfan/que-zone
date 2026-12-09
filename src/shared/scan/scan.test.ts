import { describe, expect, it } from 'vitest';
import { BurstDetector, MAX_KEY_GAP_MS } from './burst';
import { parseScan, scanTarget } from './parse';

const TOKEN = 'aB3_-xYz0123456789abcdefghijklmnopqrstuv'.slice(0, 39);

describe('parseScan', () => {
  it('reads a sticker address, old and new', () => {
    expect(parseScan(`https://qz.example/s/${TOKEN}`)).toEqual({ kind: 'tag', token: TOKEN });
    expect(parseScan(`  http://localhost:3000/t/${TOKEN}\n`)).toEqual({ kind: 'tag', token: TOKEN });
    expect(parseScan(TOKEN)).toEqual({ kind: 'tag', token: TOKEN });
  });

  it('searches for anything else, and ignores blanks', () => {
    expect(parseScan('QZ-000123')).toEqual({ kind: 'search', query: 'QZ-000123' });
    expect(parseScan(`https://qz.example/s/${TOKEN}x`)).toMatchObject({ kind: 'search' });
    expect(parseScan('   ')).toBeNull();
  });

  it('always sends a tag to the staff scan address', () => {
    expect(scanTarget({ kind: 'tag', token: TOKEN })).toBe(`/s/${TOKEN}`);
    expect(scanTarget({ kind: 'search', query: 'a b&c' })).toBe('/tickets?q=a%20b%26c');
  });
});

/** Types `text` with `gap` ms between keys, a Shift before each capital letter, then `end`. */
function type(detector: BurstDetector, text: string, gap: number, end = 'Enter', start = 1000) {
  let time = start;
  for (const char of text) {
    if (char !== char.toLowerCase()) detector.push({ key: 'Shift', time: (time += 1) });
    detector.push({ key: char, time: (time += gap) });
  }
  return detector.push({ key: end, time: time + gap });
}

describe('BurstDetector', () => {
  const address = `http://localhost:3000/s/${TOKEN}`;

  it('catches a scanner burst with capitals, ending in Enter or Tab', () => {
    expect(type(new BurstDetector(), address, 5)).toBe(address);
    expect(type(new BurstDetector(), address, 5, 'Tab')).toBe(address);
  });

  it('ignores people typing and short bursts', () => {
    expect(type(new BurstDetector(), address, MAX_KEY_GAP_MS + 40)).toBeNull();
    expect(type(new BurstDetector(), 'QZ-12', 5)).toBeNull();
  });

  it('starts again after a pause', () => {
    const detector = new BurstDetector();
    type(detector, 'slow words', 200, 'x');
    expect(type(detector, address, 5, 'Enter', 10_000)).toBe(address);
  });
});
