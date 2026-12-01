import { RequirePermission } from "@/components/require-auth"
import { UsersPage } from "@/views/users"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="users.manage">
      <Tabs
        tabs={[
          { label: "Users & Roles", href: "/settings/users" },
          { label: "Bulk Data Import", href: "/excel/import-master-hub" },
          { label: "Reports", href: "/settings/reports" },
          { label: "Audit Logs", href: "/settings/audit" },
          { label: "General Settings", href: "/settings/settings" },
        ]}
        aria-label="System & Settings sections"
      />
      <UsersPage />
    </RequirePermission>
  )
}
