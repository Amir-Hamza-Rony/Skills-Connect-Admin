import { RequirePermission } from "@/components/require-auth"
import { ExternalAgentsPage } from "@/views/external-agents"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="clients.view">
      <Tabs
        tabs={[
          { label: "Brokers & Agencies", href: "/partner/external-agents" },
          { label: "Wholesale Tier Assignments", href: "/partner/external-agents/tiers" },
        ]}
        aria-label="External Agents sections"
      />
      <ExternalAgentsPage />
    </RequirePermission>
  )
}
