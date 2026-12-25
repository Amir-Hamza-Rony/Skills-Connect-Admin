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
 * Try to recover a real person's name from a contact string that was
 * mistakenly stored in a name field. Contact strings look like:
 *   "(02) 9061 5331 | joseph@careerskills.edu.au | https://careerskills.edu.au"
 *   "0432 670 327 | admin@ata.education | Unit 1 194 Military Rd GUILDFORD NSW 2161"
 *
 * Splits on " | " or "|" and returns the first part that looks like a name
 * (not a phone, email, or URL). Returns fallback when no name-like part exists.
 */
const EMAIL_PART_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_PART_RE = /^https?:\/\//i;
const PLACEHOLDER_PART_RE = /^\[(?:link removed|object object|object|redacted|removed)\]$/i;
const ADDRESS_PART_RE =
  /(?:^|\s)\d+\s*[A-Za-z]|\b(?:unit|suite|level|shop|office|po box|gpo box)\s+\d|\b(?:rd|road|street|st|avenue|ave|drive|dr|lane|ln|highway|hwy|boulevard|blvd|court|ct|place|pl|terrace|tce)\b|\b(?:nsw|vic|qld|wa|sa|tas|act|nt)\b/i;

function isNameLikePart(part: string): boolean {
  if (!part) return false;
  if (LITERAL_OBJECT_RE.test(part)) return false;
  if (PLACEHOLDER_PART_RE.test(part)) return false;
  if (URL_PART_RE.test(part)) return false;
  if (EMAIL_PART_RE.test(part)) return false;
  if (/^[+\d\s\-()]{7,}$/.test(part)) return false;
  if (/\[link removed\]/i.test(part)) return false;
  if (/[<>]/.test(part)) return false;
  if (ADDRESS_PART_RE.test(part)) return false;
  if (!/[A-Za-z]/.test(part)) return false;
  if (part.length > 100) return false;
  return true;
}

/**
 * Recover a real display name from a name field that may have been polluted
 * with a contact string, an address, a placeholder or a literal
 * "[object Object]". Returns the first name-like segment (split on "|") or
 * the fallback when every segment is contact/address/placeholder content.
 */
export function recoverNameFromContact(value: unknown, fallback = "—"): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  if (!trimmed) return fallback
  if (LITERAL_OBJECT_RE.test(trimmed)) return fallback
  // Contact strings may be pipe-separated; names containing a pipe are rare.
  const parts = trimmed.split(/\s*\|\s*/)
  for (const raw of parts) {
    const p = raw.trim()
    if (isNameLikePart(p)) return p
  }
  // Single non-pipe string that is a contact / address / placeholder -> fallback.
  return fallback
}

/**
 * Recover a display identity from an agent name field that may contain a
 * contact string (pipe-separated phone | email | url). Prefers the first
 * email part, then the first name-like part. Never invents a name.
 */
export function recoverAgentName(value: unknown, fallback = "—"): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  if (!trimmed || LITERAL_OBJECT_RE.test(trimmed)) return fallback
  const parts = trimmed.split(/\s*\|\s*/)
  for (const raw of parts) {
    const p = raw.trim()
    if (!p) continue
    if (EMAIL_PART_RE.test(p)) return p
    if (isNameLikePart(p)) return p
  }
  // Whole string is name-like (no pipes).
  if (isNameLikePart(trimmed)) return trimmed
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
