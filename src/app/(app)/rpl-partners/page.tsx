import { RequirePermission } from "@/components/require-auth"
import { RtoPartnersPage } from "@/views/rto-partners"

export default function Page() {
  return (
    <RequirePermission perm="rplPartners.view">
      <RtoPartnersPage />
    </RequirePermission>
  )
}
