"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"

/**
 * Legacy QuickBooks path. Canonical QuickBooks settings live at
 * `/settings/quickbooks`; keep a single tab/entry point by redirecting here.
 */
export default function IntegrationsQuickBooksPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace("/settings/quickbooks")
  }, [router])
  return null
}
