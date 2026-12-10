/**
 * Audio for the web call (M32). Google's Live API takes 16 kHz 16-bit mono PCM and answers with 24 kHz;
 * both travel as base64. Pure functions, used in the browser and tested in Node.
 */
export const INPUT_RATE = 16_000;
export const OUTPUT_RATE = 24_000;

/** Averages the microphone's samples down to 16 kHz and turns them into 16-bit integers. */
export function downsampleTo16k(input: Float32Array, fromRate: number): Int16Array {
  const ratio = fromRate / INPUT_RATE;
  if (ratio < 1) throw new Error('The microphone rate is below 16 kHz.');
  const length = Math.floor(input.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j]!;
    const value = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
    out[i] = Math.round(value < 0 ? value * 0x8000 : value * 0x7fff);
  }
  return out;
}

/** 16-bit little-endian PCM bytes to samples between -1 and 1, for an AudioBuffer. */
export function pcm16ToFloat(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < out.length; i += 1) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

/** The bytes of 16-bit samples in little-endian order, as the API expects on every platform. */
export function int16ToBytes(samples: Int16Array): Uint8Array {
  const out = new Uint8Array(samples.length * 2);
  const view = new DataView(out.buffer);
  samples.forEach((sample, i) => view.setInt16(i * 2, sample, true));
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** "9:05" for the time left on the call. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
