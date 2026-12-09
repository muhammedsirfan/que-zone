/**
 * Spots a USB barcode scanner: it "types" a whole address in a fast burst of keys and ends with Enter
 * (some end with Tab). People type far slower than this.
 */
export const MAX_KEY_GAP_MS = 50;
export const MIN_BURST_LENGTH = 20;

export interface BurstKey {
  key: string;
  /** Milliseconds, e.g. `event.timeStamp`. */
  time: number;
}

export class BurstDetector {
  private buffer = '';
  private last = -Infinity;

  /**
   * Feed every keydown. Returns the scanned text when a burst ends, otherwise null. Keys that print
   * nothing (Shift before each capital letter, Control, …) are ignored and do not break a burst.
   */
  push({ key, time }: BurstKey): string | null {
    if (key === 'Enter' || key === 'Tab') {
      const fast = time - this.last <= MAX_KEY_GAP_MS;
      const text = this.buffer;
      this.reset();
      return fast && text.length >= MIN_BURST_LENGTH ? text : null;
    }
    if (key.length !== 1) return null;
    if (time - this.last > MAX_KEY_GAP_MS) this.buffer = '';
    this.buffer += key;
    this.last = time;
    return null;
  }

  reset() {
    this.buffer = '';
    this.last = -Infinity;
  }
}
