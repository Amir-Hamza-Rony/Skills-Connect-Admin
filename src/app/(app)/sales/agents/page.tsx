import { RequirePermission } from "@/components/require-auth"
import { AgentsPage } from "@/views/agents"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="agents.manage">
      <Tabs
        tabs={[
          { label: "Sales Staff Directory", href: "/sales/agents" },
          { label: "Commission Rules Engine", href: "/finance/commission-rules" },
        ]}
        aria-label="In-House Sales Team sections"
      />
      <AgentsPage />
    </RequirePermission>
  )
}
