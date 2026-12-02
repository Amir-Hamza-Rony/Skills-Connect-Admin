import { RequirePermission } from "@/components/require-auth"
import { PricingPage } from "@/views/pricing"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="pricing.manage">
      <Tabs
        tabs={[
          { label: "In-House Retail Lists (B2C)", href: "/pricing/lists" },
          { label: "External Broker Lists (B2B)", href: "/pricing/lists/b2b" },
          { label: "Price Categories & Tiers", href: "/pricing/categories" },
          { label: "Additional Fees", href: "/pricing/fees" },
        ]}
        aria-label="Pricing sections"
      />
      <PricingPage />
    </RequirePermission>
  )
}
