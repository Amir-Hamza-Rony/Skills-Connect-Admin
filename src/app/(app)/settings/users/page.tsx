"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { UsersPage } from "@/views/users"
import { ExcelBulkStudentsPage } from "@/views/excel-bulk-import"
import { ReportsPage } from "@/views/reports"
import { AuditPage } from "@/views/audit"
import { SettingsPage } from "@/views/settings"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * System & Settings hub — single page with horizontal tabs.
 * All settings sub-pages switch in place without navigating away
 * (Manual v6.0 §4 same-page tab rule).
 */
type SettingsTab =
  | "/settings/users"
  | "/excel/import-master-hub"
  | "/settings/reports"
  | "/settings/audit"
  | "/settings/settings"

export default function Page() {
  const [tab, setTab] = useState<SettingsTab>("/settings/users")

  return (
    <RequirePermission perm="users.manage">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "Users & Roles", href: "/settings/users" },
            { label: "Bulk Data Import", href: "/excel/import-master-hub" },
            { label: "Reports", href: "/settings/reports" },
            { label: "Audit Logs", href: "/settings/audit" },
            { label: "Settings", href: "/settings/settings" },
          ]}
          value={tab}
          onValueChange={(href: string) => setTab(href as SettingsTab)}
          aria-label="System & Settings sections"
        />
        <TabPanel value={tab} href="/settings/users">
          <UsersPage />
        </TabPanel>
        <TabPanel value={tab} href="/excel/import-master-hub">
          <ExcelBulkStudentsPage />
        </TabPanel>
        <TabPanel value={tab} href="/settings/reports">
          <ReportsPage />
        </TabPanel>
        <TabPanel value={tab} href="/settings/audit">
          <AuditPage />
        </TabPanel>
        <TabPanel value={tab} href="/settings/settings">
          <SettingsPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
