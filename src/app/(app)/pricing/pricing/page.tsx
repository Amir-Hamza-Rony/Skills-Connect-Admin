"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { PricingPage } from "@/views/pricing"
import { PriceListsPage } from "@/views/price-lists"
import { PriceListsB2BPage } from "@/views/price-lists-b2b"
import { PriceCategoriesPage } from "@/views/price-categories"
import { AdditionalFeesPage } from "@/views/additional-fees"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * Pricing hub — single page with horizontal tabs.
 * All pricing sub-pages switch in place without navigating away
 * (Manual v6.0 §4 same-page tab rule).
 */
type PricingTab =
  | "/pricing/pricing"
  | "/pricing/lists"
  | "/pricing/lists/b2b"
  | "/pricing/categories"
  | "/pricing/fees"

export default function Page() {
  const [tab, setTab] = useState<PricingTab>("/pricing/pricing")

  return (
    <RequirePermission perm="pricing.manage">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "Supplier Pricing", href: "/pricing/pricing" },
            { label: "In-House Retail Lists (B2C)", href: "/pricing/lists" },
            { label: "External Broker Lists (B2B)", href: "/pricing/lists/b2b" },
            { label: "Price Categories & Tiers", href: "/pricing/categories" },
            { label: "Additional Fees", href: "/pricing/fees" },
          ]}
          value={tab}
          onValueChange={(href: string) => setTab(href as PricingTab)}
          aria-label="Pricing sections"
        />
        <TabPanel value={tab} href="/pricing/pricing">
          <PricingPage />
        </TabPanel>
        <TabPanel value={tab} href="/pricing/lists">
          <PriceListsPage />
        </TabPanel>
        <TabPanel value={tab} href="/pricing/lists/b2b">
          <PriceListsB2BPage />
        </TabPanel>
        <TabPanel value={tab} href="/pricing/categories">
          <PriceCategoriesPage />
        </TabPanel>
        <TabPanel value={tab} href="/pricing/fees">
          <AdditionalFeesPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
