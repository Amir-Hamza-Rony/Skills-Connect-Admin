"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth"
import { ROLE_PORTAL, resolvePrimaryRole } from "@/lib/permissions"

/**
 * Dashboard entry point — redirects to the role's permitted portal.
 *
 * Canonical roles (and their legacy aliases, normalised by
 * `resolvePrimaryRole`) map to the five portals defined in `ROLE_PORTAL`:
 *   SUPER_ADMIN (ADMIN)      → /admin
 *   OPS_ADMIN / ACCOUNTS     → /ops  (EMPLOYEE aliases to OPS_ADMIN)
 *   SALES_BDC (BDC)          → /sales
 *   EXTERNAL_BROKER (B2B)    → /partner
 *   CANDIDATE                → /applicant
 */
export function Dashboard() {
  const { user, authLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (authLoading || !user) return
    const role = resolvePrimaryRole({ role: user.role, roleNames: user.roleNames })
    const target = role ? ROLE_PORTAL[role] : "/login"
    router.replace(target || "/login")
  }, [authLoading, user, router])

  return null
}
