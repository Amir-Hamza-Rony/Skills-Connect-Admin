"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { AgentsPage } from "@/views/agents"
import { CommissionRulesPage } from "@/views/commission-rules"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * In-House Sales Team hub — single page with horizontal tabs.
 * "Sales Staff Directory" and "Commission Rules Engine" switch in place
 * without navigating away (Manual v6.0 §4 same-page tab rule).
 */
export default function Page() {
  const [tab, setTab] = useState<"/sales/agents" | "/finance/commission-rules">(
    "/sales/agents",
  )

  return (
    <RequirePermission perm="agents.manage">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "Sales Staff Directory", href: "/sales/agents" },
            { label: "Commission Rules Engine", href: "/finance/commission-rules" },
          ]}
          value={tab}
          onValueChange={(href: string) => setTab(href as "/sales/agents" | "/finance/commission-rules")}
          aria-label="In-House Sales Team sections"
        />
        <TabPanel value={tab} href="/sales/agents">
          <AgentsPage />
        </TabPanel>
        <TabPanel value={tab} href="/finance/commission-rules">
          <CommissionRulesPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
