import { RequirePermission } from "@/components/require-auth"
import { PriceListsPage } from "@/views/price-lists"
import { PricingTabs } from "@/components/pricing-tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PricingTabs />
      <PriceListsPage />
    </RequirePermission>
  )
}
