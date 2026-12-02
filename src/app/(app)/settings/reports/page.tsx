import { RequirePermission } from "@/components/require-auth"
import { ReportsPage } from "@/views/reports"
import { Tabs } from "@/components/ui/tabs"

const SETTINGS_TABS = [
  { label: "Users & Roles", href: "/settings/users" },
  { label: "Bulk Data Import", href: "/excel/import-master-hub" },
  { label: "Reports", href: "/settings/reports" },
  { label: "Audit Logs", href: "/settings/audit" },
  { label: "Settings", href: "/settings/settings" },
]

export default function Page() {
  return (
    <RequirePermission perm="reports.view">
      <Tabs tabs={SETTINGS_TABS} aria-label="System & Settings sections" />
      <ReportsPage />
    </RequirePermission>
  )
}
