import { RequirePermission } from "@/components/require-auth"
import { CommissionsPage } from "@/views/commissions"

export default function Page() {
  return (
    <RequirePermission perm="finance.view">
      <CommissionsPage />
    </RequirePermission>
  )
}
