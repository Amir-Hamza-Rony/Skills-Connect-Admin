"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Menu, X } from "lucide-react"

import { RequirePortal } from "@/components/require-auth"
import { useAuth } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { roleDisplayName } from "@/lib/store"

/**
 * Candidate portal layout (/applicant).
 *
 * Wrapped in RequirePortal so a candidate who lands here without the CANDIDATE
 * role is redirected to their permitted portal (docs v5.1 §6 QA #1).
 *
 * Independent scroll regions mirror the admin AppShell design.
 */
export default function ApplicantLayout({ children }: { children: ReactNode }) {
  const { user, authLoading, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login?from=/applicant")
  }, [authLoading, user, router])

  // Close the mobile drawer whenever the route changes or Escape is pressed.
  useEffect(() => {
    setNavOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!navOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [navOpen])

  // During auth loading we deliberately do NOT render a full-page spinner
  // here: that would replace the applicant shell (sidebar + header) with a
  // dark blank frame. Render the shell normally during auth loading so the
  // navigation chrome stays visible; individual pages show their own
  // content-area skeletons.
  if (!user) {
    return null
  }

  const links: Array<{ href: string; label: string; match: (p: string) => boolean }> = [
    { href: "/applicant", label: "Dashboard", match: (p) => p === "/applicant" },
    { href: "/applicant/id-vault", label: "100-Point ID Vault", match: (p) => p.startsWith("/applicant/id-vault") },
    { href: "/applicant/avetmiss", label: "Enrolment Form", match: (p) => p.startsWith("/applicant/avetmiss") },
    { href: "/applicant/evidence", label: "Evidence Upload", match: (p) => p.startsWith("/applicant/evidence") },
    { href: "/applicant/certificate", label: "Certificate", match: (p) => p.startsWith("/applicant/certificate") },
  ]
  if (user.channelType === "IN_HOUSE_B2C") {
    links.push({
      href: "/applicant/invoices",
      label: "My Invoices",
      match: (p) => p.startsWith("/applicant/invoices"),
    })
  }

  const sidebar = (
    <>
      <div className="p-6 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="size-8 rounded-lg bg-primary flex items-center justify-center text-lg font-bold text-primary-foreground">
            S
          </span>
          <span className="font-semibold text-sm tracking-tight">Skills Connect</span>
        </div>
        <button
          type="button"
          onClick={() => setNavOpen(false)}
          aria-label="Close navigation"
          className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:hidden"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <nav className="mt-6 space-y-1 px-4" aria-label="Applicant portal">
        {links.map((l) => {
          const active = l.match(pathname)
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
                active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary"
              }`}
              onClick={() => setNavOpen(false)}
            >
              {l.label}
            </Link>
          )
        })}
      </nav>
      <div className="mt-auto p-4 border-t border-border">
        <Button
          variant="outline"
          onClick={() => {
            logout()
            router.replace("/login")
          }}
          className="w-full"
        >
          Sign out
        </Button>
      </div>
    </>
  )

  return (
    <RequirePortal>
      <div className="flex h-dvh overflow-hidden bg-background text-foreground">
        <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-border bg-secondary/30">
          {sidebar}
        </aside>

        {navOpen && (
          <div className="fixed inset-0 z-40 md:hidden">
            <div
              className="absolute inset-0 bg-black/50"
              aria-hidden
              onClick={() => setNavOpen(false)}
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Applicant navigation"
              className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-border bg-background shadow-xl"
            >
              {sidebar}
            </aside>
          </div>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border bg-background px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                aria-label="Open navigation"
                aria-expanded={navOpen}
                className="rounded-md p-1.5 text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <Menu className="size-5" aria-hidden />
              </button>
              <h1 className="text-sm font-semibold">{pageTitle(pathname)}</h1>
              <span className="h-3 w-3 rounded-full bg-emerald-500" />
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-xs text-muted-foreground sm:inline">{user.email}</span>
              <span className="text-xs uppercase tracking-wider text-muted-foreground">
                {roleDisplayName(user.role)}
              </span>
            </div>
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6">
            {children}
          </main>
        </div>
      </div>
    </RequirePortal>
  )
}

function pageTitle(pathname: string): string {
  if (pathname === "/applicant") return "Dashboard"
  if (pathname.startsWith("/applicant/id-vault")) return "100-Point ID Vault"
  if (pathname.startsWith("/applicant/avetmiss")) return "Enrolment Form"
  if (pathname.startsWith("/applicant/evidence")) return "Evidence Upload"
  if (pathname.startsWith("/applicant/certificate")) return "Certificate"
  if (pathname.startsWith("/applicant/invoices")) return "My Invoices"
  return "Applicant Portal"
}
