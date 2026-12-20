"use client"
import { Bell, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useAuth } from "@/lib/auth"
import { GlobalSearch } from "@/components/global-search"
import { initialsOf } from "@/components/layout/sidebar"
import { ThemeToggle } from "@/components/theme-toggle"

/** Breadcrumb labels for canonical and legacy paths. */
const CRUMBS: Record<string, [string, string]> = {
  "/admin": ["System", "Admin Portal"],
  "/ops": ["System", "Operations Portal"],
  "/sales": ["System", "Sales Portal"],
  "/partner": ["System", "Partner Portal"],
  "/dashboard/super-admin": ["Overview", "Super Admin"],
  "/dashboard/admin": ["Overview", "Admin"],
  "/dashboard/bdc-agent": ["Overview", "BDC Agent"],
  "/dashboard/b2b-agent": ["Overview", "B2B Agent"],
  "/dashboard/employee": ["Overview", "Employee"],
  "/dashboard": ["Overview", "Dashboard"],
  "/applications/new": ["Management", "New Application"],
  "/applications": ["Management", "Applications"],
  "/candidates": ["Management", "Applicants"],
  "/clients": ["Management", "Applicants"],
  "/enrolments": ["Management", "Applications"],
  "/orders": ["Management", "Applications"],
  "/provider/qualifications": ["Management", "Qualifications"],
  "/provider/qualifications/bundles": ["Management", "Qualification Bundles"],
  "/qualifications": ["Management", "Qualifications"],
  "/provider/rtos": ["Management", "RTOs & Partners"],
  "/rtos": ["Management", "RTOs & Partners"],
  "/provider/rpl-partners": ["Management", "RTO Partners"],
  "/rpl-partners": ["Management", "RTO Partners"],
  "/provider/scopes": ["Management", "Qualification Scopes"],
  "/provider/enrolment-kits": ["Management", "Enrolment Kits"],
  "/enrolment-kits": ["Management", "Enrolment Kits"],
  "/scopes": ["Management", "Qualification Scopes"],
  "/sales/agents": ["Management", "In-House Sales Team"],
  "/agents": ["Management", "In-House Sales Team"],
  "/qualification-rto-mappings": ["Management", "Qualification ↔ RTO"],
  "/partner/external-agents/tiers": ["Partners", "Wholesale Tier Assignments"],
  "/partner/external-agents": ["Partners", "External Agents (B2B)"],
  "/pricing/pricing": ["Management", "Supplier Pricing"],
  "/pricing/lists/b2b": ["Management", "External Broker Lists (B2B)"],
  "/pricing/lists": ["Management", "In-House Retail Lists (B2C)"],
  "/pricing/categories": ["Management", "Price Categories & Tiers"],
  "/pricing/fees": ["Management", "Additional Fees"],
  "/pricing": ["Management", "Pricing"],
  "/price-categories": ["Management", "Price Categories & Tiers"],
  "/price-lists": ["Management", "Price Lists"],
  "/additional-fees": ["Management", "Additional Fees"],
  "/price-matrix-import": ["Excel", "Price Matrix Import"],
  "/documents": ["Operations", "Documents"],
  "/workflow": ["Operations", "Workflow"],
  "/rto-processing": ["Operations", "RTO Processing"],
  "/finance/finance": ["Operations", "Finance"],
  "/finance/rto-bills": ["Finance", "RTO Bills"],
  "/finance/commissions": ["Finance", "Commissions"],
  "/finance/bdc-commission-ledger": ["Finance", "BDC Commission Ledger"],
  "/finance": ["Operations", "Finance"],
  "/finance/commission-rules": ["Finance", "Commission Rules"],
  "/finance/commission-records": ["Finance", "Commission Records"],
  "/finance/commission-payouts": ["Finance", "Commission Payouts"],
  "/commission-rules": ["Finance", "Commission Rules"],
  "/commission-records": ["Finance", "Commission Records"],
  "/commission-payouts": ["Finance", "Commission Payouts"],
  "/certificate-deliveries": ["Operations", "Certificate Deliveries"],
  "/settings/reports": ["System", "Reports"],
  "/settings/audit": ["System", "Audit"],
  "/settings/users": ["System", "Users"],
  "/settings/roles": ["System", "Roles"],
  "/settings/settings": ["System", "Settings"],
  "/settings/quickbooks": ["Integrations", "QuickBooks"],
  "/settings/reconciliation": ["Finance", "Reconciliation"],
  "/reports": ["System", "Reports"],
  "/audit": ["System", "Audit"],
  "/users": ["System", "Users"],
  "/roles": ["System", "Roles"],
  "/settings": ["System", "Settings"],
  "/reconciliation": ["Finance", "Reconciliation"],
  "/integrations/quickbooks": ["Integrations", "QuickBooks"],
}
/** Dynamic routes matched by prefix. */
const DYNAMIC_CRUMBS: Array<[RegExp, [string, string]]> = [
  [/^\/orders\//, ["Management", "Applications"]],
  [/^\/enrolments\//, ["Management", "Applications"]],
  [/^\/candidates\//, ["Management", "Applicant Profile"]],
  [/^\/clients\//, ["Management", "Applicant Profile"]],
  [/^\/applications\//, ["Management", "Applications"]],
  [/^\/excel\//, ["Excel", "Import"]],
]
/**
 * Get breadcrumb crumbs for the current pathname.
 * Matches exact paths first, then prefix-based matches,
 * then falls back to "Overview / Dashboard".
 */
function useCrumbs(pathname: string): [string, string] {
  // Try exact match
  const exact = CRUMBS[pathname]
  if (exact) return exact

  // Try prefix match (longest key first so nested paths win over their parent).
  const prefixEntries = Object.entries(CRUMBS).sort((a, b) => b[0].length - a[0].length)
  for (const [key, value] of prefixEntries) {
    if (pathname === key || pathname.startsWith(key + "/")) return value
  }

  // Try dynamic routes
  const dynamic = DYNAMIC_CRUMBS.find(([re]) => re.test(pathname))
  if (dynamic) return dynamic[1]

  // Fallback
  return ["Overview", "Dashboard"]
}

/**
 * Fixed top header: drawer trigger (mobile) + breadcrumb + search trigger
 * + theme switcher + notifications + user chip.
 */
export function Header({
  onOpenNav,
  onToggleCollapse,
  collapsed,
}: {
  onOpenNav: () => void
  onToggleCollapse: () => void
  collapsed?: boolean
}) {
  const pathname = usePathname()
  const { user } = useAuth()
  const [parent, current] = useCrumbs(pathname)
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-background px-3 sm:gap-3 sm:px-5">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="rounded-md p-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-pressed={collapsed}
        className="hidden rounded-md border p-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:flex"
      >
        <CollapseIcon className="size-5" aria-hidden />
      </button>

      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
        <span className="text-muted-foreground">{parent}</span>
        <span aria-hidden className="text-muted-foreground">/</span>
        <span aria-current="page" className="truncate font-medium">
          {current}
        </span>
      </nav>

      <div className="flex-1" />

      <GlobalSearch />

      <ThemeToggle />

      <button
        type="button"
        aria-label="Notifications (not configured)"
        className="rounded-md p-2 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        disabled
      >
        <Bell className="size-5" aria-hidden />
        <span className="sr-only">Notifications are not yet configured</span>
      </button>

      <Link
        href="/users"
        title={user ? `${user.name} — ${user.email}` : "Account"}
        aria-label="Account"
        className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex"
      >
        {user ? initialsOf(user.name) : "–"}
      </Link>
    </header>
  )
}
