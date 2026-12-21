// A few related buttons that read as one control: a light tray with a hairline, the buttons quiet inside it (design guide).
import * as React from "react"
import { cn } from "@/lib/utils"

/** The tray. Give each button `buttonGroupItem` (with `buttonVariants({ variant: "ghost" })`) so it lifts to white on hover. */
function ButtonGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="group"
      data-slot="button-group"
      className={cn("inline-flex items-center gap-0.5 rounded-[var(--radius-control)] border border-border bg-muted p-0.5", className)}
      {...props}
    />
  )
}

/** What a button inside the tray adds to a ghost button: a slightly smaller corner, and white with a hairline of shadow on hover or focus. */
const buttonGroupItem = "rounded-[calc(var(--radius-control)-2px)] hover:bg-background hover:shadow-sm focus-visible:bg-background"

export { ButtonGroup, buttonGroupItem }
