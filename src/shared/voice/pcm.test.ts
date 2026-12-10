import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64, clock, downsampleTo16k, int16ToBytes, pcm16ToFloat } from './pcm';

describe('web call audio', () => {
  it('averages 48 kHz down to 16 kHz and scales to 16 bits', () => {
    const input = new Float32Array([1, 1, 1, -1, -1, -1, 0.5, 0.5, 0.5]);
    expect(Array.from(downsampleTo16k(input, 48_000))).toEqual([32767, -32768, 16384]);
  });

  it('keeps 16 kHz as it is and clips loud samples', () => {
    expect(Array.from(downsampleTo16k(new Float32Array([2, -2, 0]), 16_000))).toEqual([32767, -32768, 0]);
  });

  it('refuses a microphone slower than 16 kHz', () => {
    expect(() => downsampleTo16k(new Float32Array(10), 8_000)).toThrow();
  });

  it('round-trips samples through little-endian bytes and base64', () => {
    const samples = new Int16Array([0, 1, -1, 32767, -32768]);
    const base64 = bytesToBase64(int16ToBytes(samples));
    const bytes = base64ToBytes(base64);
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0, 0, 1, 0]);
    expect(Array.from(pcm16ToFloat(bytes))).toEqual([0, 1 / 32768, -1 / 32768, 32767 / 32768, -1]);
  });

  it('writes the time left as minutes and seconds', () => {
    expect(clock(600)).toBe('10:00');
    expect(clock(65.9)).toBe('1:05');
    expect(clock(-3)).toBe('0:00');
  });
});
