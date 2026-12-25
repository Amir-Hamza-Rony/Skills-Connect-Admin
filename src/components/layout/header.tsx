"use client"
import { Bell, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useAuth } from "@/lib/auth"
import { GlobalSearch } from "@/components/global-search"
import { initialsOf } from "@/components/layout/sidebar"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"

/** Breadcrumb labels — parents match sidebar section titles, children match sidebar link labels. */
const CRUMBS: Record<string, [string, string]> = {
  "/dashboard": ["Overview", "Dashboard"],
  "/enrolments": ["Operations", "Applications"],
  "/orders": ["Operations", "Applications"],
  "/applications": ["Operations", "Applications"],
  "/applications/new": ["Operations", "Applications"],
  "/candidates": ["Operations", "Applicants"],
  "/clients": ["Operations", "Applications"],
  "/provider/qualifications": ["Provider Module", "Qualifications"],
  "/qualifications": ["Provider Module", "Qualifications"],
  "/provider/rtos": ["Provider Module", "RTOs & Partners"],
  "/rtos": ["Provider Module", "RTOs & Partners"],
  "/certificate-deliveries": ["Provider Module", "Certificates"],
  "/sales/agents": ["Sales & Channels", "In-House Sales Team"],
  "/agents": ["Sales & Channels", "In-House Sales Team"],
  "/partner/external-agents": ["Sales & Channels", "External Agents"],
  "/rpl-partners": ["Sales & Channels", "External Agents"],
  "/pricing": ["Pricing & Finance", "Pricing"],
  "/pricing/pricing": ["Pricing & Finance", "Pricing"],
  "/finance": ["Pricing & Finance", "Finance & Payouts"],
  "/finance/finance": ["Pricing & Finance", "Finance & Payouts"],
  "/settings/users": ["Settings", "System & Settings"],
  "/settings/roles": ["Settings", "System & Settings"],
  "/settings/audit": ["Settings", "System & Settings"],
  "/settings/settings": ["Settings", "System & Settings"],
  "/settings/quickbooks": ["Settings", "System & Settings"],
  "/settings/reconciliation": ["Settings", "System & Settings"],
  "/reports": ["Settings", "System & Settings"],
  "/audit": ["Settings", "System & Settings"],
  "/users": ["Settings", "System & Settings"],
  "/roles": ["Settings", "System & Settings"],
};

/** Dynamic routes matched by prefix. */
const DYNAMIC_CRUMBS: Array<[RegExp, [string, string]]> = [
  [/^\/orders\//, ["Operations", "Applications"]],
  [/^\/enrolments\//, ["Operations", "Applications"]],
  [/^\/applications\//, ["Operations", "Applications"]],
  [/^\/clients\//, ["Operations", "Applications"]],
  [/^\/candidates\//, ["Operations", "Applicants"]],
  [/^\/excel\//, ["Operations", "Import"]],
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
 * Card background, teal accent line, heading-token title, visible icons.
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
    <header className="flex h-16 shrink-0 items-center gap-2 border-b-2 border-border bg-card px-3 sm:gap-3 sm:px-5">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="rounded-md p-2 text-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-primary lg:hidden hairline-line"
      >
        <Menu className="size-5" aria-hidden />
      </button>

      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-pressed={collapsed}
        className="hidden rounded-md border border-border/60 p-2 text-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-primary lg:flex hairline-line"
      >
        <CollapseIcon className="size-5" aria-hidden />
      </button>

      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
        <span className="text-muted-foreground">{parent}</span>
        <span aria-hidden className="text-muted-foreground/50">/</span>
        <span aria-current="page" className="font-medium text-foreground whitespace-nowrap">
          {current}
        </span>
      </nav>

      <div className="flex-1" />

      <GlobalSearch />

      <ThemeToggle />

      {user?.roleNames?.includes("SUPER_ADMIN") && (
        <Badge className="border border-primary/20 bg-primary/10 text-primary">
          Super Admin
        </Badge>
      )}

      <button
        type="button"
        aria-label="Notifications (not configured)"
        className="rounded-md p-2 text-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-primary disabled:text-foreground/40 disabled:bg-transparent hairline-line"
        disabled
      >
        <Bell className="size-5" aria-hidden />
        <span className="sr-only">Notifications are not yet configured</span>
      </button>

      <Link
        href="/users"
        title={user ? `${user.name} — ${user.email}` : "Account"}
        aria-label="Account"
        className="hidden size-8 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-primary sm:flex"
      >
        {user ? initialsOf(user.name) : "–"}
      </Link>
    </header>
  )
}
