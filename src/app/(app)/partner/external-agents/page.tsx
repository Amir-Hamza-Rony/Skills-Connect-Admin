"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { ExternalAgentsPage } from "@/views/external-agents"
import { WholesaleTierAssignmentsPage } from "@/views/tiers"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * External Agents hub — single page with horizontal tabs.
 * "External Agent" and "External Agent Tiers" switch in place
 * without navigating away (Manual v6.0 §4 same-page tab rule).
 */
export default function Page() {
  const [tab, setTab] = useState<"/partner/external-agents" | "/partner/external-agents/tiers">(
    "/partner/external-agents",
  )

  return (
    <RequirePermission perm="clients.view">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "External Agent", href: "/partner/external-agents" },
            { label: "External Agent Tiers", href: "/partner/external-agents/tiers" },
          ]}
          value={tab}
          onValueChange={(href: string) =>
            setTab(href as "/partner/external-agents" | "/partner/external-agents/tiers")
          }
          aria-label="External Agents sections"
        />
        <TabPanel value={tab} href="/partner/external-agents">
          <ExternalAgentsPage />
        </TabPanel>
        <TabPanel value={tab} href="/partner/external-agents/tiers">
          <WholesaleTierAssignmentsPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
