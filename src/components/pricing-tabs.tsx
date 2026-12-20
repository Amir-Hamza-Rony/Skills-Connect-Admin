"use client"

import { Tabs } from "@/components/ui/tabs"

export const PRICING_TABS = [
  { label: "Supplier Pricing", href: "/pricing/pricing" },
  { label: "In-House Retail Lists (B2C)", href: "/pricing/lists" },
  { label: "External Broker Lists (B2B)", href: "/pricing/lists/b2b" },
  { label: "Price Categories & Tiers", href: "/pricing/categories" },
  { label: "Additional Fees", href: "/pricing/fees" },
]

export function PricingTabs() {
  return <Tabs tabs={PRICING_TABS} aria-label="Pricing sections" />
}
