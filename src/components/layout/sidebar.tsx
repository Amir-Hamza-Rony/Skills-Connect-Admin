"use client"
import { useEffect } from "react"
import { LogOut } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useAuth } from "@/lib/auth"
import { NAV_SECTIONS } from "@/components/layout/nav"
import { ROUTE_PERMISSIONS, hasPermission } from "@/lib/permissions"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

export function initialsOf(name: string | null | undefined): string {
  if (!name || !name.trim()) {
    return "?"
  }
  return name
    .split(/\s+/)
    .map((p) => p.replace(/[^A-Za-z]/g, "").charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?"
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5",
        collapsed ? "justify-center px-0" : "px-4",
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground text-lg font-bold">
        S
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold leading-tight text-sidebar-foreground">
            Skills Connect
          </span>
          <span className="block truncate text-xs text-sidebar-muted">
            Admin Portal
          </span>
        </span>
      )}
    </div>
  )
}

function NavList({
  onNavigate,
  collapsed,
}: {
  onNavigate?: () => void
  collapsed?: boolean
}) {
  const { permissions } = useAuth()
  const pathname = usePathname()
  return (
    <nav
      aria-label="Primary"
      className={cn("space-y-5", collapsed ? "px-1.5" : "px-2")}
    >
      {NAV_SECTIONS.map((section, idx) => {
        const visible = section.items.filter((item) => {
          const required = ROUTE_PERMISSIONS[item.href]
          return !required || hasPermission(permissions, required)
        })
        if (visible.length === 0) return null
        return (
          <div key={`${section.title}-${idx}`}>
            {!collapsed && (
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
                {section.title}
              </p>
            )}
            <ul className="space-y-0.5">
              {visible.map((item) => {
                const Icon = item.icon
                const isActive =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => onNavigate?.()}
                      title={collapsed ? item.label : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors outline-none hairline-line",
                        "focus-visible:ring-2 focus-visible:ring-ring",
                        collapsed && "justify-center px-0",
                        isActive
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-sidebar-foreground hover:text-sidebar-foreground",
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {!collapsed && item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

function UserCard({ collapsed }: { collapsed?: boolean }) {
  const { user, logout } = useAuth()
  if (!user) return null
  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-2">
        <span
          title={`${user.name} — ${user.email}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-white/10 text-xs font-bold text-sidebar-foreground"
        >
          {initialsOf(user.name)}
        </span>
        <button
          type="button"
          onClick={logout}
          aria-label="Sign out"
          title="Sign out"
          className="rounded-md p-1.5 text-sidebar-foreground/80 outline-none hover:bg-white/10 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-white"
        >
          <LogOut className="size-4" aria-hidden />
        </button>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 border border-sidebar-border bg-white/10">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-white/20 text-xs font-bold text-sidebar-foreground">
        {initialsOf(user.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-sidebar-foreground">{user.name}</span>
        <span className="block truncate text-xs text-sidebar-muted">
          {user.email}
        </span>
      </span>
      <button
        type="button"
        onClick={logout}
        aria-label="Sign out"
        title="Sign out"
        className="rounded-md p-1.5 text-sidebar-foreground/80 outline-none hover:bg-white/10 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-white"
      >
        <LogOut className="size-4" aria-hidden />
      </button>
    </div>
  )
}

/**
 * Desktop sidebar: fixed full-height column, collapsible to icon-only.
 * Deep Slate surface; subtle slate→teal gradient on the sidebar header
 * (Brand strip). Nav scrolls independently; user card at the bottom.
 */
export function Sidebar({ collapsed }: { collapsed?: boolean }) {
  return (
    <aside
      className={cn(
        "hidden h-dvh shrink-0 flex-col border-r border-sidebar-border transition-[width] duration-200 lg:flex",
        "bg-sidebar text-sidebar-foreground",
        collapsed ? "w-[68px]" : "w-72",
      )}
    >
      <div className="shrink-0 pt-5">
        <Brand collapsed={collapsed} />
      </div>
      <Separator className="mx-4 my-4 w-auto shrink-0 border-sidebar-border" />
      {/* Independent scroll container #1 — sidebar nav only. */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-4 sidebar-scroll">
        <NavList collapsed={collapsed} />
      </div>
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <UserCard collapsed={collapsed} />
      </div>
    </aside>
  )
}

/**
 * Mobile drawer: overlay with its own scroll, Escape to close,
 * body scroll locked while open.
 */
export function SidebarDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  // Escape to close + lock body scroll while the drawer is open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
      <div
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden
      />
      <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar">
        <div className="flex shrink-0 items-center justify-between py-5 pe-2">
          <Brand />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="rounded-md p-2 text-sidebar-foreground/80 outline-none hover:bg-white/10 hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-white"
            // Auto-focus so Tab order starts inside the drawer.
            ref={(el) => el?.focus()}
          >
            ✕
          </button>
        </div>
        <Separator className="mx-4 mb-4 w-auto shrink-0 border-sidebar-border" />
        <div className="min-h-0 flex-1 overflow-y-auto pb-4 sidebar-scroll">
          <NavList onNavigate={onClose} />
        </div>
        <div className="shrink-0 border-t border-sidebar-border p-3">
          <UserCard />
        </div>
      </aside>
    </div>
  )
}
