/**
 * Shared display formatting for dates, enum-like codes and safe text.
 * Keeps raw ISO strings and raw enum keys from leaking into the UI.
 */

export function formatDate(
  value: string | Date | null | undefined,
  fallback = "—",
): string {
  if (value == null || value === "") return fallback
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return fallback
  return d.toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" })
}

export function formatDateTime(
  value: string | Date | null | undefined,
  fallback = "—",
): string {
  if (value == null || value === "") return fallback
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return fallback
  return d.toLocaleString("en-AU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/** Turn SCREAMING_SNAKE / kebab / lower codes into readable Title Case words. */
export function humanizeEnum(value: string | null | undefined, fallback = "—"): string {
  if (value == null || value === "") return fallback
  const s = String(value).trim()
  if (!s) return fallback
  return s
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export const CHANNEL_LABELS: Record<string, string> = {
  IN_HOUSE_B2C: "In-house (B2C)",
  EXTERNAL_B2B: "External broker (B2B)",
}

export function channelLabel(value: string | null | undefined): string {
  if (!value) return "—"
  return CHANNEL_LABELS[value] ?? humanizeEnum(value)
}

/** Pattern matching literal "[object Object]" (case-insensitive). */
const LITERAL_OBJECT_RE = /\[object object\]/i;

/** Pattern matching contact-string content: email, URL, or phone-like anywhere in the string. */
const CONTACT_PATTERN_RE = /[^\s@]+@[^\s@]+\.[^\s@]+|https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b[-a-zA-Z0-9()@:%_\+.~#?&\/=]*|^[+\d\s\-()]{7,}$/;

/**
 * Safely render a value that may be an object/array without [object Object].
 * Treats literal "[object Object]" strings and contact-string content
 * (email / URL / phone) as missing, returning the fallback.
 */
export function readableValue(value: unknown, fallback = "—"): string {
  if (value == null || value === "") return fallback
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    if (LITERAL_OBJECT_RE.test(trimmed)) return fallback
    if (CONTACT_PATTERN_RE.test(trimmed)) return fallback
    return trimmed
  }
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : fallback
  if (typeof value === "boolean") return value ? "Yes" : "No"
  try {
    return JSON.stringify(value)
  } catch {
    return fallback
  }
}

/**
 * Extract a display-safe string from a value that may be a string, an object
 * (e.g. {en: "VQ001"}, {value: "Alpha"}), or any other type. Never renders
 * "[object Object]" or raw contact strings.
 */
export function safeString(value: unknown, fallback = "—"): string {
  if (value == null || value === "") return fallback
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    if (LITERAL_OBJECT_RE.test(trimmed)) return fallback
    if (CONTACT_PATTERN_RE.test(trimmed)) return fallback
    return trimmed
  }
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : fallback
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>
    for (const key of ["en", "value", "name", "title", "code", "label", "text"]) {
      const v = obj[key]
      if (typeof v === "string" && v.trim()) return v.trim()
      if (typeof v === "number" && Number.isFinite(v)) return String(v)
    }
    // No usable string key: fall back to readableValue (JSON, not "[object Object]")
    return readableValue(value, fallback)
  }
  return fallback
}

/**
 * Chain multiple candidate fields, returning the first non-fallback safe string.
 * Useful when name may be "[object Object]" or a contact string but email/code
 * holds the real display value.
 */
export function safeStringChain(fallback: string, ...candidates: Array<unknown>): string {
  for (const c of candidates) {
    const s = safeString(c, fallback)
    if (s !== fallback) return s
  }
  return fallback
}

/** True only for a literal "[object Object]" string (case-insensitive). */
export function isObjectLiteral(value: unknown): boolean {
  if (typeof value !== "string") return false
  return LITERAL_OBJECT_RE.test(value.trim())
}

/**
 * Replace a literal "[object Object]" with `fallback`, preserving every other
 * string value (including real emails and phones that `safeString` treats as
 * contact strings). Use for fields where a real value must never be hidden.
 */
export function unobject(value: unknown, fallback = "—"): string {
  if (value == null || value === "") return fallback
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return fallback
    if (LITERAL_OBJECT_RE.test(trimmed)) return fallback
    return trimmed
  }
  return fallback
}

/**
 * Resolve a display label for an id joined against a name map.
 * - null / missing id  -> `unassignedLabel` (record exists but not assigned)
 * - present id, no match in map -> `unknownLabel` (dangling reference)
 * - present id, match -> the matched name
 */
export function labelForId(
  map: Map<string, string>,
  id: unknown,
  opts: { unknownLabel?: string; unassignedLabel?: string } = {},
): string {
  const { unknownLabel = "Unknown", unassignedLabel = "Unassigned" } = opts
  if (id == null || id === "") return unassignedLabel
  return map.get(String(id)) ?? unknownLabel
}
