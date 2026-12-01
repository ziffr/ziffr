// A checkbox the browser itself ticks (design guide): for a plain form whose boxes are read or ticked through the page,
// such as a list that is sent as a plain GET. For a checkbox whose state React holds, take `ui/checkbox`.

import * as React from "react"
import { cn } from "@/lib/utils"

/** The checkbox. Give it a name through a label or `aria-label`; wrap it in a 44 px label where it stands alone. */
function NativeCheckbox({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <input
      type="checkbox"
      data-slot="native-checkbox"
      className={cn(
        "size-4 shrink-0 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { NativeCheckbox }
