"use client"

import { Tabs } from "@/components/ui/tabs"

export const PROVIDER_TABS = [
  { label: "RTOs", href: "/provider/rtos" },
  { label: "RTO Partners", href: "/provider/rpl-partners" },
  { label: "Enrolment Kits", href: "/provider/enrolment-kits" },
]

export function ProviderTabs() {
  return <Tabs tabs={PROVIDER_TABS} aria-label="RTOs & Partners sections" />
}
