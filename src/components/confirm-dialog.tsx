"use client"

import { useCallback, useState, type ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/dialog"

export interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  /** May return a promise; rejections are caught and shown instead of crashing. */
  onConfirm: () => void | Promise<unknown>
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "destructive" | "default"
  loading?: boolean
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "default",
  loading = false,
}: ConfirmDialogProps) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = useCallback(() => {
    if (confirming) return
    setError(null)
    onClose()
  }, [confirming, onClose])

  const handleConfirm = useCallback(() => {
    if (confirming) return
    setError(null)
    setConfirming(true)
    Promise.resolve()
      .then(() => onConfirm())
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "The action could not be completed.")
      })
      .finally(() => setConfirming(false))
  }, [onConfirm, confirming])

  const busy = confirming || loading

  return (
    <Dialog open={open} onClose={close} title={title} description={description}>
      <div className="flex flex-col gap-3">
        <AlertTriangle className="size-5 shrink-0 text-rose-400" aria-hidden />
        {error && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={close} disabled={confirming}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === "destructive" ? "destructive" : "default"}
            size="sm"
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
