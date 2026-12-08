const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let lastTimestampMs = 0;
let lastSequence = 0;

/**
 * Generates an RFC 9562 time-sortable UUIDv7 using Web Crypto randomness.
 * Keeps intra-millisecond monotonicity so sequential B-tree inserts avoid page splits.
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);

  let timestampMs = Math.max(0, Math.floor(nowMs));
  if (timestampMs === lastTimestampMs) {
    lastSequence = (lastSequence + 1) & 0x0fff;
    if (lastSequence === 0) {
      timestampMs += 1;
    }
  } else {
    lastTimestampMs = timestampMs;
    lastSequence = (((bytes[6] ?? 0) & 0x0f) << 8) | (bytes[7] ?? 0);
  }

  // 48-bit big-endian Unix timestamp in milliseconds
  bytes[0] = Math.floor(timestampMs / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(timestampMs / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(timestampMs / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(timestampMs / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(timestampMs / 2 ** 8) & 0xff;
  bytes[5] = timestampMs & 0xff;

  // Version 7 (0111) + 12-bit monotonic sequence
  bytes[6] = 0x70 | ((lastSequence >> 8) & 0x0f);
  bytes[7] = lastSequence & 0xff;

  // RFC 9562 variant (10xx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function isValidUuidV7(value: string): boolean {
  return UUID_V7_PATTERN.test(value);
}

export function isValidUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
