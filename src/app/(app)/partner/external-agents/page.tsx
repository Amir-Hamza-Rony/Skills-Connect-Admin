"use client"

import { Suspense } from "react"

import { RequirePermission } from "@/components/require-auth"
import { ExternalAgentsPage } from "@/views/external-agents"

/** External Agents hub — the External Agent Tiers tab was removed; the legacy
 *  `/partner/external-agents/tiers` route still resolves on its own. */
export default function Page() {
  return (
    <RequirePermission perm="clients.view">
      <Suspense fallback={null}>
        <ExternalAgentsPage />
      </Suspense>
    </RequirePermission>
  )
}
