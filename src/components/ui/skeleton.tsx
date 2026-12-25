"use client"
import { cn } from "@/lib/utils"

/**
 * Shimmer skeleton. Matches layout dimensions so content never jumps when data
 * arrives. Respects prefers-reduced-motion (animation disabled).
 */
function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-sc-shimmer rounded-md bg-sc-shimmer", className)}
      {...props}
    />
  )
}

export { Skeleton }
