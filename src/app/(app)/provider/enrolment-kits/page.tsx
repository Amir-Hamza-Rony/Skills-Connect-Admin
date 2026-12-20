import { RequirePermission } from "@/components/require-auth"
import { EnrolmentKitsPage } from "@/views/enrolment-kits"
import { ProviderTabs } from "@/components/provider-tabs"

export default function Page() {
  return (
    <RequirePermission perm="scopes.manage">
      <ProviderTabs />
      <EnrolmentKitsPage />
    </RequirePermission>
  )
}
