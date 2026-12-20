"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"

import { useAuth } from "@/lib/auth"
import { hasPermission, resolvePrimaryRole } from "@/lib/permissions"
import { portalRedirectFor } from "@/lib/route-guard"
import type { Permission } from "@/lib/types"
import { Skeleton } from "@/components/ui/skeleton"

/** Redirects anonymous visitors to /login (preserves intended route). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, authLoading } = useAuth()
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      const from =
        pathname && pathname !== "/login"
          ? `?from=${encodeURIComponent(pathname)}`
          : ""
      router.replace(`/login${from}`)
      return
    }
    // Candidates have their own dedicated portal outside the staff shell.
    const role = resolvePrimaryRole({ role: user.role, roleNames: user.roleNames })
    if (role === "CANDIDATE" && !pathname.startsWith("/applicant")) {
      router.replace("/applicant")
    }
  }, [authLoading, user, pathname, router])

  // During auth loading we deliberately do NOT render a full-page skeleton
  // here: that would replace the AppShell (sidebar + header) with a dark blank
  // frame. The AppLayout renders the shell directly during auth loading so the
  // navigation chrome stays visible while individual pages show content-area
  // skeletons. See AppLayout for the auth-loading branch.
  if (!user) {
    return null
  }
  const role = resolvePrimaryRole({ role: user.role, roleNames: user.roleNames })
  if (role === "CANDIDATE" && !pathname.startsWith("/applicant")) {
    return null
  }
  return <>{children}</>
}

/**
 * UX-only permission gate.
 *
 * Hiding a page the caller cannot use is a courtesy, NOT a control. The server
 * re-derives permissions from the database on every request and enforces them
 * with `requirePermission`, so navigating straight to a forbidden URL gets a
 * 403 from the API even when this component is bypassed.
 */
export function RequirePermission({
  perm,
  children,
}: {
  perm: Permission
  children: ReactNode
}) {
  const { user, permissions, authLoading } = useAuth()
  if (authLoading) {
    return <Skeleton className="h-40 w-full" aria-label="Loading permissions" />
  }
  // SUPER_ADMIN bypass — mirrors the server-side requirePermission middleware.
  // A SUPER_ADMIN role grants full administrative access regardless of the
  // specific permission being checked.
  if (user?.roleNames?.includes("SUPER_ADMIN")) {
    return <>{children}</>
  }
  if (!hasPermission(permissions, perm)) {
    return (
      <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-8 text-center">
          <h1 className="text-lg font-bold">Not authorised</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your role does not include the <code>{perm}</code> permission.
          </p>
        </div>
      </div>
    )
  }
  return <>{children}</>
}

/**
 * Portal route guard — docs v5.1 §6 QA #1.
 *
 * Redirects a user who lands on a portal they are not permitted to access
 * (e.g., a SALES_BDC typing /admin or /partner) to their permitted portal.
 * Use inside each portal layout or as a wrapper around portal page trees.
 */
export function RequirePortal({ children }: { children: ReactNode }) {
  const { user, authLoading } = useAuth()
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    if (authLoading || !user) return
    const redirectTo = portalRedirectFor(
      user.roleNames,
      user.channelType,
      pathname,
    )
    if (redirectTo) {
      router.replace(redirectTo)
    }
  }, [authLoading, user, pathname, router])

  if (authLoading || !user) return null
  return <>{children}</>
}