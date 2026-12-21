"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { RtosPage } from "@/views/rtos"
import { RtoPartnersPage } from "@/views/rto-partners"
import { EnrolmentKitsPage } from "@/views/enrolment-kits"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * RTOs & Partners hub — single page with horizontal tabs.
 * "RTOs", "RTO Partners" and "Enrolment Kits" switch in place without
 * navigating away (Manual v6.0 §4 same-page tab rule).
 */
export default function Page() {
  const [tab, setTab] = useState<"/provider/rtos" | "/provider/rpl-partners" | "/provider/enrolment-kits">(
    "/provider/rtos",
  )

  return (
    <RequirePermission perm="rto.manage">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "RTOs", href: "/provider/rtos" },
            { label: "RTO Partners", href: "/provider/rpl-partners" },
            { label: "Enrolment Kits", href: "/provider/enrolment-kits" },
          ]}
          value={tab}
          onValueChange={(href: string) =>
            setTab(
              href as "/provider/rtos" | "/provider/rpl-partners" | "/provider/enrolment-kits",
            )
          }
          aria-label="RTOs & Partners sections"
        />
        <TabPanel value={tab} href="/provider/rtos">
          <RtosPage />
        </TabPanel>
        <TabPanel value={tab} href="/provider/rpl-partners">
          <RtoPartnersPage />
        </TabPanel>
        <TabPanel value={tab} href="/provider/enrolment-kits">
          <EnrolmentKitsPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
