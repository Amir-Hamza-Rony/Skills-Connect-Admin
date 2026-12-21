import { RequirePermission } from "@/components/require-auth"
import { PriceListsB2BPage } from "@/views/price-lists-b2b"
import { PricingTabs } from "@/components/pricing-tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PricingTabs />
      <PriceListsB2BPage />
    </RequirePermission>
  )
}
