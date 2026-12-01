// The bar of places along the bottom of a phone, and the rows of the menu its More tab opens (design guide, phone
// guide). The app shell's way around below 768 px; nothing else draws one.

import * as React from "react"
import { cn } from "@/lib/utils"

/** The bar, fixed to the bottom of the screen below 768 px. Give it an `aria-label`. */
function TabBar({ className, ...props }: React.ComponentProps<"nav">) {
  return (
    <nav
      data-slot="tab-bar"
      // The side padding keeps the longest word clear of the screen's edge at 320 px.
      className={cn("fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background px-1.5 pb-[env(safe-area-inset-bottom)] md:hidden", className)}
      {...props}
    />
  )
}

// A link is cloned from `render`; without one the item is a button.
type Pressed = Omit<React.ComponentProps<"button">, "children"> & { render?: React.ReactElement<Record<string, unknown>> }

function pressed({ render, ...props }: Pressed & Record<string, unknown>, children: React.ReactNode) {
  return render
    ? React.cloneElement(render, props, children)
    : <button type="button" {...props}>{children}</button>
}

/**
 * One place in the bar: an icon over its word, 52 px high. `active` marks the page you are on; `selected` looks the
 * same for a tab that opens something. `render` makes it a link, otherwise it is a button.
 */
function TabBarItem({ icon, label, active, selected, badge, className, ...props }: Pressed & { icon: React.ReactNode; label: string; active?: boolean; selected?: boolean; badge?: number }) {
  return pressed(
    {
      ...props,
      "data-slot": "tab-bar-item",
      "data-active": active || selected ? "true" : undefined,
      "aria-current": active ? "page" : undefined,
      className: cn("relative flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] text-xs text-muted-foreground outline-none focus-visible:bg-muted data-[active=true]:font-semibold data-[active=true]:text-foreground max-[359px]:text-[11px] [&_svg]:size-5", className),
    },
    <>
      {icon}
      <span>{label}</span>
      {badge ? <span className="fig absolute top-1 left-1/2 ml-1.5 min-w-4 rounded-full bg-foreground px-1 text-center text-xs leading-4 text-background">{badge}</span> : null}
    </>
  )
}

/** A full-width 44 px row of a menu in a bottom sheet: a link with `render`, otherwise a button. */
function MenuRow({ icon, active, className, children, ...props }: Pressed & { icon?: React.ReactNode; active?: boolean; children: React.ReactNode }) {
  return pressed(
    {
      ...props,
      "data-slot": "menu-row",
      "aria-current": active ? "page" : undefined,
      className: cn("flex h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-2 text-left text-sm outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-muted aria-[current=page]:font-medium [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground", className),
    },
    <>{icon}{children}</>
  )
}

export { MenuRow, TabBar, TabBarItem }
