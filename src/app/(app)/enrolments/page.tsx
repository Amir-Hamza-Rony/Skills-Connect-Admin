import { Suspense } from "react"

import { RequirePermission } from "@/components/require-auth"
import { OrdersPage } from "@/views/orders"
import { Tabs } from "@/components/ui/tabs"

export default function Page() {
  return (
    <RequirePermission perm="orders.view">
      <Suspense fallback={null}>
        <Tabs
          tabs={[
            { label: "All Applications", href: "/enrolments" },
            { label: "Applicant Directory", href: "/candidates" },
            { label: "Documents", href: "/documents" },
            { label: "Workflow", href: "/workflow" },
          ]}
          aria-label="Applications sections"
        />
        <OrdersPage />
      </Suspense>
    </RequirePermission>
  )
}
