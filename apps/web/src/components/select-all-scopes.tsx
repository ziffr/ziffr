"use client";
// "Select all" over a list of permissions (GLOSSARY: Access Key, Assistant Connection): one box, partly ticked when some are.
import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { selectAllState, selectAllToggled } from "@/lib/select-all";
import { cn } from "@/lib/utils";
import type { Scope } from "@ziffr/core/actor";

/** One box for a whole list: `listed` is what it covers, `tickable` what a press may tick. */
export function SelectAllScopes({ listed, tickable = listed, current, onChange, label = "Select all", name, hint, className }: { listed: Scope[]; tickable?: Scope[]; current: Scope[]; onChange: (s: Scope[]) => void; label?: string; name?: string; hint?: string; className?: string }) {
  const id = useId();
  return (
    <label className={cn("flex min-h-11 min-w-0 items-start gap-3 py-3 text-sm leading-5", className)}>
      <Checkbox className="mt-0.5" {...selectAllState(listed, tickable, current)} onCheckedChange={() => onChange(selectAllToggled(listed, tickable, current))} aria-label={name} aria-labelledby={name ? undefined : `${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} />
      <span className="min-w-0">
        <span id={`${id}-label`} className="block">{label}</span>
        {hint && <span id={`${id}-hint`} className="mt-0.5 block text-xs leading-normal font-normal text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}
