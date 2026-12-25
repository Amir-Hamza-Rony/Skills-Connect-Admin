"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth"
import { api } from "@/lib/api"
import { ROLE_PORTAL, resolvePrimaryRole } from "@/lib/permissions"
import { roleDisplayName } from "@/lib/store"
import { RequirePortal } from "@/components/require-auth"
import {
  Building2,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Users,
  Briefcase,
  Tags,
  UserCog,
  ShieldCheck,
  Settings,
  Bell,
  ScrollText,
  Cloud,
  Target,
  FileText,
  UserRound,
  ArrowRight,
  type LucideIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { KpiCard } from "@/components/dashboard/kpi-card"
import { BarChart, ChartFrame } from "@/components/dashboard/charts"

interface Stat {
  label: string
  value: string
  icon: LucideIcon
  variant: "brand" | "primary" | "accent"
  caption: string
}

/** Group order statuses into chart-friendly buckets (existing data only). */
function statusCounts(distribution: unknown[]): { label: string; value: number }[] {
  const counts = new Map<string, number>()
  for (const o of distribution as Array<{ status?: string; count?: number }>) {
    const status = o?.status ?? "Unknown"
    const key = String(status).replace(/_/g, " ")
    const label = key.charAt(0).toUpperCase() + key.slice(1).toLowerCase()
    const value = typeof o.count === "number" ? o.count : 1
    counts.set(label, (counts.get(label) ?? 0) + value)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value }))
}

export default function AdminPortal() {
  const { user, authLoading } = useAuth()
  const router = useRouter()
  const [stats, setStats] = useState<Stat[]>([])
  const [orders, setOrders] = useState<unknown[]>([])
  const [portalRole, setPortalRole] = useState<string | null>(null)

  useEffect(() => {
    if (authLoading || !user) return
    const role = resolvePrimaryRole({ role: user.role, roleNames: user.roleNames })
    setPortalRole(role ?? null)
    if (role !== "SUPER_ADMIN") {
      router.replace((role && ROLE_PORTAL[role]) || "/dashboard")
    }
  }, [authLoading, user, router])

  useEffect(() => {
    if (authLoading || !user) return
    let cancelled = false
    void (async () => {
      try {
        const [q, r, a, u, o] = await Promise.all([
          api.get<{ total?: number; items?: unknown[] }>("/masters/qualifications"),
          api.get<{ total?: number; items?: unknown[] }>("/masters/rtos"),
          api.get<{ total?: number; items?: unknown[] }>("/masters/agents"),
          api.get<{ total?: number; users?: unknown[] }>("/users"),
          api.get<{ charts?: { statusDistribution?: Array<{ status?: string; count?: number }> } }>("/reports/dashboard"),
        ])
        if (cancelled) return
        setOrders((o?.charts?.statusDistribution ?? []) as unknown[])
        setStats([
          { label: "Applications", value: String((o?.charts?.statusDistribution ?? []).reduce((s, x) => s + (typeof x.count === "number" ? x.count : 0), 0)), icon: ClipboardList, variant: "accent", caption: "Active enrolments" },
          { label: "Qualifications", value: String(q?.total ?? q?.items?.length ?? 0), icon: GraduationCap, variant: "brand", caption: "Provider master records" },
          { label: "RTOs & Partners", value: String(r?.total ?? r?.items?.length ?? 0), icon: Building2, variant: "primary", caption: "Issuing providers" },
          { label: "Staff / Users", value: String(u?.total ?? u?.users?.length ?? 0), icon: Users, variant: "accent", caption: "Portal user accounts" },
          { label: "In-House Sales Team", value: String(a?.total ?? a?.items?.length ?? 0), icon: Briefcase, variant: "brand", caption: "Active sales agents" },
        ])
      } catch {
        /* stats optional — cards stay empty until the API responds */
      }
    })()
    return () => { cancelled = true }
  }, [authLoading, user])

  if (authLoading) {
    return (
      <div className="flex h-dvh items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }
  if (!user) return null

  const chartData = statusCounts(orders)

  return (
    <RequirePortal>
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border">
          <div>
            <h1 className="text-[24px] font-[700] tracking-tight sm:text-[24px] text-foreground">
              Executive Overview
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Whole-of-business performance · Super Admin Portal
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="border border-primary/20 bg-primary/10 text-primary">
              {portalRole ? roleDisplayName(portalRole) : "—"}
            </Badge>
            <Badge variant="success">Live data</Badge>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-5">
          {stats.map((s) => (
            <KpiCard
              key={s.label}
              label={s.label}
              caption={s.caption}
              icon={s.icon}
              value={s.value}
              variant={s.variant}
            />
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2 overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">
                Applications by status
              </CardTitle>
              <CardDescription>
                Applications (enrolments) grouped by pipeline status — existing order
                data only, no external calls.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <ChartFrame title="" caption={chartData.length ? "Bar width = share of the largest status group." : undefined}>
                <BarChart data={chartData} labelKey="label" valueKey="value" />
              </ChartFrame>
              {chartData.length === 0 && (
                <p className="mt-4 text-sm text-muted-foreground">No applications to chart yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">Quick actions</CardTitle>
              <CardDescription>
                Common starting points — each opens in its own section.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 space-y-3">
              {[
                {
                  label: "New application",
                  description: "Start a Level 1 intake for a new applicant.",
                  href: "/applications/new",
                  icon: ClipboardList,
                  variant: "primary",
                },
                {
                  label: "Review applications",
                  description: "Work the Applications queue and status pipeline.",
                  href: "/enrolments",
                  icon: LayoutDashboard,
                  variant: "accent",
                },
                {
                  label: "Supplier pricing",
                  description: "Manage wholesale cost routes per qualification → RTO.",
                  href: "/pricing/pricing",
                  icon: Tags,
                  variant: "brand",
                },
              ].map((action) => (
                <Card
                  key={action.label}
                  className={cn(
                    "border p-4 transition-colors hover:border-primary/40",
                    "bg-secondary border-secondary/50",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground mb-2">
                        <action.icon className="size-5" aria-hidden />
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">{action.label}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">{action.description}</p>
                    </div>
                    <Link href={action.href}>
                      <Button size="sm" className="w-auto">
                        Go <ArrowRight className="size-4 ml-1" aria-hidden />
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">Management</CardTitle>
              <CardDescription>Applicants, enrolments, qualifications, RTOs, agents, pricing</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={Users} label="Applicants" href="/candidates" />
              <NavLinkItem icon={ClipboardList} label="Applications" href="/enrolments" />
              <NavLinkItem icon={GraduationCap} label="Qualifications" href="/provider/qualifications" />
              <NavLinkItem icon={Building2} label="RTOs & Partners" href="/provider/rtos" />
              <NavLinkItem icon={Briefcase} label="In-House Sales Team" href="/sales/agents" />
              <NavLinkItem icon={Tags} label="Pricing" href="/pricing/pricing" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">Provider Module</CardTitle>
              <CardDescription>Qualification scopes, enrolment kits, RPL partners</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={Target} label="Qualification Scopes" href="/provider/scopes" />
              <NavLinkItem icon={FileText} label="Enrolment Kits" href="/provider/enrolment-kits" />
              <NavLinkItem icon={UserRound} label="External Agents" href="/partner/external-agents" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-foreground">System</CardTitle>
              <CardDescription>Users, roles, settings, audit, reports</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <NavLinkItem icon={UserCog} label="Users" href="/settings/users" />
              <NavLinkItem icon={ShieldCheck} label="Roles" href="/settings/roles" />
              <NavLinkItem icon={Settings} label="Settings" href="/settings/settings" />
              <NavLinkItem icon={Bell} label="Audit" href="/settings/audit" />
              <NavLinkItem icon={ScrollText} label="Reports" href="/settings/reports" />
              <NavLinkItem icon={Cloud} label="QuickBooks" href="/settings/quickbooks" />
            </CardContent>
          </Card>
        </div>
      </div>
    </RequirePortal>
  )
}

function NavLinkItem({ icon: Icon, label, href }: { icon: any; label: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-foreground/80 hover:bg-primary/5 hover:text-primary transition-colors"
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </Link>
  )
}
