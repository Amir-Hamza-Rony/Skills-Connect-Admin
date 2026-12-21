"use client"
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { DataTable } from "@/components/data-table"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuth } from "@/lib/auth"
import {
  clientDisplayName,
  listClients,
  listOrders,
  listTasks,
  updateTaskStatus,
} from "@/lib/ops-store"
import { listUserDirectory } from "@/lib/store"
import type { Client, Order, TaskStatus, UserRef, WorkflowTask } from "@/lib/types"
import { applicantName } from "@/views/clients"
import { formatDate } from "@/lib/format"

const STATUS_VARIANT: Record<TaskStatus, "secondary" | "info" | "success" | "destructive"> = {
  Todo: "secondary",
  "In Progress": "info",
  Done: "success",
  Blocked: "destructive",
}

/** Operations task board — auto-created on stage entry, updated here. */
export function TasksPage() {
  const { user: me } = useAuth()
  const [tasks, setTasks] = useState<WorkflowTask[] | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [users, setUsers] = useState<UserRef[]>([])

  useEffect(() => {
    void (async () => {
      const [t, o, c, u] = await Promise.all([
        listTasks(),
        listOrders(),
        listClients(),
        listUserDirectory(),
      ])
      setTasks(t)
      setOrders(o)
      setClients(c)
      setUsers(u)
    })()
  }, [])

  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders])
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users])

  async function onStatus(t: WorkflowTask, s: TaskStatus) {
    const updated = await updateTaskStatus(t.id, s, me?.id ?? "preview-user")
    setTasks((prev) => prev?.map((x) => (x.id === updated.id ? updated : x)) ?? null)
  }

  if (!tasks) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 p-4 sm:p-6">
        <Skeleton className="h-10 w-56" aria-label="Loading tasks" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Workflow</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Operational tasks · {tasks.length} open and done
          </p>
        </div>
        <Badge variant="success">Live data</Badge>
      </div>

      <DataTable<WorkflowTask>
        rows={tasks}
        emptyMessage="No tasks — new orders auto-create onboarding tasks."
        rowLabel={(t) => t.title}
        columns={[
          {
            key: "task",
            label: "Task",
            render: (t) => (
              <span>
                <span className="font-medium">{t.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {t.stage}
                  {t.dueDate ? ` · due ${formatDate(t.dueDate)}` : ""}
                  {t.assigneeId ? ` · ${userById.get(t.assigneeId)?.name ?? "Unassigned"}` : " · unassigned"}
                </span>
              </span>
            ),
          },
          {
            key: "order",
            label: "Enrolment",
            render: (t) => (
              <Link href={`/orders/${t.orderId}`} className="text-primary underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring rounded text-xs">
                {(() => {
                  const ord = orderById.get(t.orderId)
                  const name = clientDisplayName(clientById.get(ord?.clientId ?? ""))
                  return name !== "—" ? name : `Enrolment ${t.orderId.slice(-8)}`
                })()}
              </Link>
            ),
          },
          {
            key: "priority",
            label: "Priority",
            render: (t) => <Badge variant="outline">{t.priority}</Badge>,
          },
          {
            key: "status",
            label: "Status",
            render: (t) => (
              <div className="flex flex-col gap-1">
                <select
                  aria-label={`Status for ${t.title}`}
                  value={t.status}
                  onChange={(e) => void onStatus(t, e.target.value as TaskStatus)}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.keys(STATUS_VARIANT) as TaskStatus[]).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {t.overdue && (
                  <Badge variant="destructive" className="text-[10px]">
                    Overdue
                  </Badge>
                )}
              </div>
            ),
          },
          {
            key: "state",
            label: "State",
            render: (t) => <Badge variant={STATUS_VARIANT[t.status]}>{t.status}</Badge>,
          },
        ]}
      />
    </div>
  )
}
