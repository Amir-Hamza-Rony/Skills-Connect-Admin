"use client"

import { Suspense, useState } from "react"

import { RequirePermission } from "@/components/require-auth"
import { FinancePage } from "@/views/finance"
import { CommissionsPage } from "@/views/commissions"
import { RtoBillsPage } from "@/views/rto-bills"
import { ReconciliationPage } from "@/views/reconciliation"
import { QuickBooksPage } from "@/views/quickbooks"
import { Tabs, TabPanel } from "@/components/ui/tabs"

/**
 * Finance & Payouts hub — single page with horizontal tabs.
 * All finance sub-pages switch in place without navigating away
 * (Manual v6.0 §4 same-page tab rule).
 */
type FinanceTab =
  | "/finance/finance"
  | "/finance/commissions"
  | "/finance/rto-bills"
  | "/settings/reconciliation"
  | "/settings/quickbooks"

export default function Page() {
  const [tab, setTab] = useState<FinanceTab>("/finance/finance")

  return (
    <RequirePermission perm="finance.view">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "Invoices & Payments", href: "/finance/finance" },
            { label: "Staff Commissions (incl. BDC)", href: "/finance/commissions" },
            { label: "RTO Bills", href: "/finance/rto-bills" },
            { label: "Reconciliation", href: "/settings/reconciliation" },
            { label: "QuickBooks", href: "/settings/quickbooks" },
          ]}
          value={tab}
          onValueChange={(href: string) => setTab(href as FinanceTab)}
          aria-label="Finance & Payouts sections"
        />
        <TabPanel value={tab} href="/finance/finance">
          <FinancePage />
        </TabPanel>
        <TabPanel value={tab} href="/finance/commissions">
          <CommissionsPage />
        </TabPanel>
        <TabPanel value={tab} href="/finance/rto-bills">
          <RtoBillsPage />
        </TabPanel>
        <TabPanel value={tab} href="/settings/reconciliation">
          <ReconciliationPage />
        </TabPanel>
        <TabPanel value={tab} href="/settings/quickbooks">
          <QuickBooksPage />
        </TabPanel>
      </Suspense>
    </RequirePermission>
  )
}
