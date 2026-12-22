/**
 * Normalization helpers for audit `before`/`after` snapshots.
 *
 * Older audit records were written through a naive recursive object walk that
 * turned MongoDB ObjectIds/Buffers into `{ buffer: { "0": … } }` and Dates into
 * `{}`. These helpers decode those legacy shapes into readable primitives
 * (hex ids, ISO date strings, null) so the audit API and viewer never expose
 * raw objects. New audit writes use the same normalization.
 */

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordHash",
  "token",
  "tokens",
  "refreshToken",
  "accessToken",
  "secret",
  "jwt",
  "session",
]);

type PlainObject = Record<string, unknown>;

interface NormalizeOptions {
  /** Replace sensitive keys with "[REDACTED]" (used for writes). */
  redactSensitive?: boolean;
}

function isRecord(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isByte(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 255;
}

function bytesToHex(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/** Matches `{ "0": 107, "1": …, "11": … }` (contiguous byte map). */
function numericByteMapBytes(value: unknown): number[] | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (keys.length === 0) return null;
  const bytes: number[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = String(i);
    if (!Object.prototype.hasOwnProperty.call(value, key)) return null;
    const byte = value[key];
    if (!isByte(byte)) return null;
    bytes.push(byte);
  }
  return bytes;
}

function bufferBytes(value: unknown): number[] | null {
  if (value instanceof Uint8Array) return Array.from(value);
  if (value instanceof ArrayBuffer) return Array.from(new Uint8Array(value));
  if (Array.isArray(value) && value.length > 0 && value.every(isByte)) {
    return value as number[];
  }
  if (isRecord(value)) {
    if (value.type === "Buffer" && Array.isArray(value.data) && value.data.length > 0 && value.data.every(isByte)) {
      return value.data as number[];
    }
    return numericByteMapBytes(value);
  }
  return null;
}

/** Decode legacy binary shapes: `{type:"Buffer",data:[…]}`, `{buffer:{0:…}}`, etc. */
function legacyBufferHex(value: PlainObject): string | null {
  if (value.type === "Buffer" && Array.isArray(value.data) && value.data.length > 0 && value.data.every(isByte)) {
    return bytesToHex(value.data as number[]);
  }
  if (Object.prototype.hasOwnProperty.call(value, "buffer")) {
    const extraKeys = Object.keys(value).filter(
      (k) => k !== "buffer" && k !== "sub_type" && k !== "_bsontype" && k !== "type",
    );
    if (extraKeys.length === 0) {
      const bytes = bufferBytes(value.buffer);
      if (bytes && bytes.length > 0) return bytesToHex(bytes);
    }
  }
  return null;
}

function objectIdHex(value: PlainObject): string | null {
  const candidate = value as { toHexString?: unknown; _bsontype?: unknown; id?: unknown; buffer?: unknown };
  if (typeof candidate.toHexString === "function") {
    try {
      const hex = (candidate.toHexString as () => unknown)();
      if (typeof hex === "string" && hex.trim()) return hex;
    } catch {
      // fall through to byte decoding
    }
  }
  if (candidate._bsontype === "ObjectId") {
    const bytes = bufferBytes(candidate.id) ?? bufferBytes(candidate.buffer);
    if (bytes) return bytesToHex(bytes);
  }
  if (typeof candidate.id === "string" && /^[a-f0-9]{24}$/i.test(candidate.id)) {
    // Only a serialized ObjectId wrapper (single `id` key). A snapshot object
    // whose domain `id` field happens to be a 24-hex string must stay an object.
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "id") return candidate.id;
  }
  return null;
}

function normalizeInner(value: unknown, opts: NormalizeOptions, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object") return String(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Uint8Array) return bytesToHex(value);
  if (value instanceof ArrayBuffer) return bytesToHex(new Uint8Array(value));
  if (seen.has(value)) return "[Circular]";

  if (Array.isArray(value)) {
    seen.add(value);
    const out = value.map((item) => normalizeInner(item, opts, seen));
    seen.delete(value);
    return out;
  }

  if (isRecord(value)) {
    const oid = objectIdHex(value);
    if (oid) return oid;

    const legacyHex = legacyBufferHex(value);
    if (legacyHex) return legacyHex;

    // Other BSON scalar wrappers (Decimal128, Long, Binary, …).
    if (typeof value._bsontype === "string") {
      if (value._bsontype === "Binary") {
        const bytes = bufferBytes(value.buffer);
        if (bytes) return bytesToHex(bytes);
      }
      const anyVal = value as { toString?: unknown };
      if (typeof anyVal.toString === "function" && anyVal.toString !== Object.prototype.toString) {
        try {
          const s = String(anyVal);
          if (s && s !== "[object Object]") return s;
        } catch {
          // ignore and fall through
        }
      }
    }

    seen.add(value);
    const out: PlainObject = {};
    let count = 0;
    for (const [key, val] of Object.entries(value)) {
      if (val === undefined) continue;
      if (opts.redactSensitive && SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = "[REDACTED]";
        count++;
        continue;
      }
      out[key] = normalizeInner(val, opts, seen);
      count++;
    }
    seen.delete(value);

    // Legacy Dates were serialized as `{}`; treat empty objects as absent so
    // they never render as raw "{}" in the audit viewer.
    if (count === 0) return null;
    return out;
  }

  return String(value);
}

/**
 * Convert an audit snapshot value into safe JSON-friendly primitives.
 * Never returns raw buffers, Dates, ObjectIds or "[object Object]" wrappers.
 */
export function normalizeAuditValue(value: unknown, opts: NormalizeOptions = {}): unknown {
  return normalizeInner(value, opts, new WeakSet<object>());
}
