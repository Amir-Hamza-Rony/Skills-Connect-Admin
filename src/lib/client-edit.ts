import type { Client, ClientContact } from "@/lib/types"

/** Street of the primary address (or first address) for edit prefill. */
export function primaryAddressStreet(c: Client | null | undefined): string {
  const list = c?.addresses ?? []
  const primary = list.find((a) => a.primary) ?? list[0]
  return primary?.street ?? ""
}

/**
 * Build the addresses array after an inline edit of the primary street.
 * Keeps city/state/postal/country from the existing primary address.
 */
export function updatedPrimaryAddresses(
  c: Client,
  street: string,
): Client["addresses"] {
  const next = (c.addresses ?? []).map((a) => ({ ...a }))
  const trimmed = street.trim()
  if (next.length === 0) {
    if (!trimmed) return []
    return [
      {
        label: "Home",
        street: trimmed,
        city: "",
        state: "",
        postalCode: "",
        country: "Australia",
        primary: true,
      },
    ]
  }
  const primaryIndex = next.findIndex((a) => a.primary)
  const index = primaryIndex >= 0 ? primaryIndex : 0
  next[index] = { ...next[index], street: trimmed, primary: true }
  return next
}

/** Keep primary email/phone contact entries in sync with top-level fields. */
export function syncPrimaryContacts(
  existing: ClientContact[] | undefined,
  email: string,
  phone: string,
): ClientContact[] {
  const next = (existing ?? []).map((ct) => ({ ...ct }))
  const setValue = (type: "email" | "phone", value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return
    const primaryIndex = next.findIndex((ct) => ct.type === type && ct.primary)
    const index =
      primaryIndex >= 0 ? primaryIndex : next.findIndex((ct) => ct.type === type)
    if (index >= 0) {
      next[index] = { ...next[index], value: trimmed }
    } else {
      next.push({
        label: type === "email" ? "Email" : "Mobile",
        type,
        value: trimmed,
        primary: true,
      })
    }
  }
  setValue("email", email)
  setValue("phone", phone)
  return next
}
