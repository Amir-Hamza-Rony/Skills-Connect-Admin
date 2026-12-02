import { RequirePermission } from "@/components/require-auth"
import { BundlesPage } from "@/views/bundles"

export default function Page() {
  return (
    <RequirePermission perm="qualifications.manage">
      <BundlesPage />
    </RequirePermission>
  )
}
