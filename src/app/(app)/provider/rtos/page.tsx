import { RequirePermission } from "@/components/require-auth"
import { RtosPage } from "@/views/rtos"
import { ProviderTabs } from "@/components/provider-tabs"

export default function Page() {
  return (
    <RequirePermission perm="rto.manage">
      <ProviderTabs />
      <RtosPage />
    </RequirePermission>
  )
}
