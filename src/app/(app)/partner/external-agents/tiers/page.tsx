import { RequirePermission } from "@/components/require-auth"
import { WholesaleTierAssignmentsPage } from "@/views/tiers"

export default function Page() {
  return (
    <RequirePermission perm="clients.view">
      <WholesaleTierAssignmentsPage />
    </RequirePermission>
  )
}
