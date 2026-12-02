import { RequirePermission } from "@/components/require-auth"
import { PriceListsB2BPage } from "@/views/price-lists-b2b"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <PriceListsB2BPage />
    </RequirePermission>
  )
}
