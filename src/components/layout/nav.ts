import {
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Cloud,
  ClipboardList,
  CreditCard,
  DollarSign,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Link,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Target,
  Tags,
  Upload,
  UserCog,
  UserRound,
  Users,
  Wallet,
  Workflow,
  type LucideIcon,
} from "lucide-react"

export interface NavItem {
  label: string
  icon: LucideIcon
  /** Route path (wired to routing in a later phase; Day-1 shell only). */
  href: string
  /** Legacy path(s) that resolve to this item (existing routes kept working). */
  legacyFrom?: string[]
}

export interface NavSection {
  title: string
  items: NavItem[]
}

/**
 * Manual v6.0 "Rule of 9" sidebar: exactly 9 clickable links across 6
 * unique section headers. Duplicate section headers removed. Every one of the
 * previous 28 sidebar destinations still resolves — either as a canonical
 * link above, a horizontal tab on its parent page, or an existing legacy
 * route (recorded in legacyFrom).
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: "/dashboard" },
    ],
  },
  {
    title: "Operations",
    items: [
      {
        label: "Applications",
        icon: ClipboardList,
        href: "/enrolments",
        legacyFrom: ["/orders", "/clients"],
      },
    ],
  },
  {
    title: "Provider Module",
    items: [
      {
        label: "Qualifications",
        icon: GraduationCap,
        href: "/provider/qualifications",
        legacyFrom: ["/qualifications"],
      },
      {
        label: "RTOs & Partners",
        icon: Building2,
        href: "/provider/rtos",
        legacyFrom: ["/rtos"],
      },
    ],
  },
  {
    title: "Sales & Channels",
    items: [
      {
        label: "In-House Sales Team",
        icon: Briefcase,
        href: "/sales/agents",
        legacyFrom: ["/agents"],
      },
      {
        label: "External Agents (B2B)",
        icon: UserRound,
        href: "/partner/external-agents",
        legacyFrom: ["/rpl-partners"],
      },
    ],
  },
  {
    title: "Pricing & Finance",
    items: [
      {
        label: "Pricing",
        icon: Tags,
        href: "/pricing/pricing",
        legacyFrom: ["/pricing"],
      },
      {
        label: "Finance & Payouts",
        icon: Wallet,
        href: "/finance/finance",
        legacyFrom: ["/finance"],
      },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        label: "System & Settings",
        icon: Settings,
        href: "/settings/users",
        legacyFrom: [
          "/users",
          "/roles",
          "/settings",
          "/reports",
          "/audit",
          "/reconciliation",
          "/integrations/quickbooks",
        ],
      },
    ],
  },
]
