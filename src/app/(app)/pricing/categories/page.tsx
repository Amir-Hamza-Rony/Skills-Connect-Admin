import { RequirePermission } from "@/components/require-auth"
import { PriceCategoriesPage } from "@/views/price-categories"
import { PricingTabs } from "@/components/pricing-tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PricingTabs />
      <PriceCategoriesPage />
    </RequirePermission>
  )
}
