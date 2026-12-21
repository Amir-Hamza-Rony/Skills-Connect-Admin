"use client"
import type { ReactNode } from "react"

import { AppShell } from "@/components/layout/app-shell"
import { RequireAuth } from "@/components/require-auth"
import { ToastProvider } from "@/components/toast"
import { useAuth } from "@/lib/auth"

/**
 * Authenticated area. Everything below this layout is wrapped in the same
 * shell (sidebar + header + independent scroll regions) the SPA used.
 *
 * During auth loading we render the shell directly (sidebar + header visible,
 * content area empty) instead of a full-page dark blank frame. Individual
 * pages show content-area skeletons until their data resolves.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  const { authLoading } = useAuth()
  if (authLoading) return <AppShell>{null}</AppShell>
  return (
    <RequireAuth>
      <ToastProvider>
        <AppShell>{children}</AppShell>
      </ToastProvider>
    </RequireAuth>
  )
}
