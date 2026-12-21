import { RequirePermission } from "@/components/require-auth"
import { RtoPartnersPage } from "@/views/rto-partners"
import { ProviderTabs } from "@/components/provider-tabs"

export default function Page() {
  return (
    <RequirePermission perm="rplPartners.view">
      <ProviderTabs />
      <RtoPartnersPage />
    </RequirePermission>
  )
}
