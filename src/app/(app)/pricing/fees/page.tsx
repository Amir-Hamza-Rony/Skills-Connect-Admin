import { RequirePermission } from "@/components/require-auth"
import { AdditionalFeesPage } from "@/views/additional-fees"
import { PricingTabs } from "@/components/pricing-tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PricingTabs />
      <AdditionalFeesPage />
    </RequirePermission>
  )
}
