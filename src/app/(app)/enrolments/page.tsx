"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { OrdersPage } from "@/views/orders"
import { ClientsPage } from "@/views/clients"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * Applications hub — single page with horizontal tabs.
 * "All Applications" and "Applicant Directory" switch in place without
 * navigating away (Manual v6.0 §4 same-page tab rule).
 */
export default function Page() {
  const [tab, setTab] = useState<"/enrolments" | "/candidates">("/enrolments")

  return (
    <RequirePermission perm="orders.view">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "All Applications", href: "/enrolments" },
            { label: "Applicant Directory", href: "/candidates" },
          ]}
          value={tab}
          onValueChange={(href: string) => setTab(href as "/enrolments" | "/candidates")}
          aria-label="Applications sections"
        />
        <TabPanel value={tab} href="/enrolments">
          <OrdersPage />
        </TabPanel>
        <TabPanel value={tab} href="/candidates">
          <ClientsPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
