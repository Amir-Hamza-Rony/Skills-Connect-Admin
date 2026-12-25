"use client"

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { X, AlertTriangle, CheckCircle, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type ToastVariant = "default" | "destructive" | "success" | "info" | "warning"

export interface Toast {
  id: string
  title: string
  description?: string
  variant: ToastVariant
  duration?: number
  action?: ReactNode
}

const VARIANT_ICON: Record<ToastVariant, React.ElementType> = {
  default: Info,
  destructive: AlertTriangle,
  success: CheckCircle,
  info: Info,
  warning: AlertTriangle,
}

/* Theme-token toast styles — never hardcoded slate/amber voids. */
const VARIANT_CLASS: Record<ToastVariant, string> = {
  default: "border border-border bg-card text-foreground",
  destructive: "border border-destructive/20 bg-destructive/5 text-destructive",
  success: "border border-success/20 bg-success/5 text-success",
  info: "border border-primary/20 bg-primary/5 text-primary",
  warning: "border border-warning/20 bg-warning/5 text-warning",
}

const VARIANT_ICON_BG: Record<ToastVariant, string> = {
  default: "bg-card/50",
  destructive: "bg-destructive/20",
  success: "bg-success/20",
  info: "bg-primary/20",
  warning: "bg-warning/20",
}
const VARIANT_ICON_TEXT: Record<ToastVariant, string> = {
  default: "text-foreground",
  destructive: "text-destructive",
  success: "text-success",
  info: "text-primary",
  warning: "text-warning",
}

export function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const Icon = VARIANT_ICON[toast.variant]
  return (
    <Card
      className={cn(
        "border rounded-xl p-4 shadow-xl animate-sc-toast-slide",
        VARIANT_CLASS[toast.variant],
      )}
      role="status"
      aria-label={toast.title}
    >
      <CardHeader className="flex flex-row items-start gap-3 py-0">
        <div className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-lg",
          VARIANT_ICON_BG[toast.variant],
        )}>
          <Icon className={cn("size-5 shrink-0", VARIANT_ICON_TEXT[toast.variant])} aria-hidden />
        </div>
        <div className="flex-1 min-w-0">
          <CardTitle className="text-sm font-medium leading-none">{toast.title}</CardTitle>
          {toast.description && (
            <CardDescription className="mt-0.5 text-xs text-muted-foreground">{toast.description}</CardDescription>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onDismiss}
          className="p-1 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </Button>
      </CardHeader>
      {toast.action && <CardFooter className="mt-3">{toast.action}</CardFooter>}
    </Card>
  )
}

interface ToastProviderProps {
  children: React.ReactNode
}

interface ToastContextValue {
  toasts: Toast[]
  addToast: (toast: Omit<Toast, "id">) => string
  dismissToast: (id: string) => void
  clearToasts: () => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const addToast = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev, { ...toast, id }])
      if (toast.duration ?? true) {
        const ms = toast.duration ?? 5000
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }, ms)
      }
      return id
    },
    [],
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const clearToasts = useCallback(() => {
    setToasts([])
  }, [])

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, addToast, dismissToast, clearToasts }),
    [toasts, addToast, dismissToast, clearToasts],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none sm:top-6 sm:right-6">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto w-full max-w-sm">
            <ToastItem toast={t} onDismiss={() => dismissToast(t.id)} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider")
  }
  return ctx
}
