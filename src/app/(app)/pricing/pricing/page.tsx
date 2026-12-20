import { RequirePermission } from "@/components/require-auth"
import { PricingPage } from "@/views/pricing"
import { PricingTabs } from "@/components/pricing-tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PricingTabs />
      <PricingPage />
    </RequirePermission>
  )
}
