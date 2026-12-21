"use client"

import { useCallback, useState } from "react"
import { AlertTriangle, HelpCircle } from "lucide-react"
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

/**
 * SweetAlert-style confirmation dialog: centered icon badge, title, message,
 * and clearly separated cancel / confirm actions with an inline busy + error
 * state. Used for every delete / irreversible action in the app so no view
 * falls back to a browser window.confirm().
 */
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
  const destructive = variant === "destructive"

  return (
    <Dialog open={open} onClose={close} title={title} description={description}>
      <div className="flex flex-col items-center gap-4 pt-1 text-center">
        <span
          className={
            destructive
              ? "flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive ring-8 ring-destructive/5"
              : "flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary ring-8 ring-primary/5"
          }
          aria-hidden
        >
          {destructive ? (
            <AlertTriangle className="size-7" />
          ) : (
            <HelpCircle className="size-7" />
          )}
        </span>
        {error && (
          <p
            role="alert"
            className="w-full rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button
            variant="outline"
            onClick={close}
            disabled={confirming}
            className="sm:min-w-28"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={busy}
            className="sm:min-w-28"
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
