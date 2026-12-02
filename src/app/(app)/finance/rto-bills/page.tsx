import { RequirePermission } from "@/components/require-auth"
import { RtoBillsPage } from "@/views/rto-bills"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="finance.view">
      <Tabs
        tabs={[
          { label: "Invoices & Payments", href: "/finance/finance" },
          { label: "Staff Commissions (incl. BDC)", href: "/finance/commissions" },
          { label: "RTO Bills", href: "/finance/rto-bills" },
          { label: "Reconciliation", href: "/settings/reconciliation" },
          { label: "QuickBooks", href: "/settings/quickbooks" },
        ]}
        aria-label="Finance & Payouts sections"
      />
      <RtoBillsPage />
    </RequirePermission>
  )
}
