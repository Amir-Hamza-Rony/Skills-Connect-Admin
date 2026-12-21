"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { QualificationsPage } from "@/views/qualifications"
import { BundlesPage } from "@/views/bundles"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * Qualifications hub — single page with horizontal tabs.
 * "Master Courses" and "Dual-Course Bundles" switch in place without
 * navigating away (Manual v6.0 §4 same-page tab rule).
 */
export default function Page() {
  const [tab, setTab] = useState<"/provider/qualifications" | "/provider/qualifications/bundles">(
    "/provider/qualifications",
  )

  return (
    <RequirePermission perm="qualifications.view">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "Master Courses", href: "/provider/qualifications" },
            { label: "Dual-Course Bundles", href: "/provider/qualifications/bundles" },
          ]}
          value={tab}
          onValueChange={(href: string) =>
            setTab(href as "/provider/qualifications" | "/provider/qualifications/bundles")
          }
          aria-label="Qualifications sections"
        />
        <TabPanel value={tab} href="/provider/qualifications">
          <QualificationsPage />
        </TabPanel>
        <TabPanel value={tab} href="/provider/qualifications/bundles">
          <BundlesPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
