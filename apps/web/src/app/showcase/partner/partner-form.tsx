"use client";
// One form of the Partner's screen (GLOSSARY: Showcase Partner, Access Word): posts to a server action, shows its line or its refusal,
// and an Access Word once. Carries the Partner's id as a hidden field, which the core checks.
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { PartnerState } from "./actions";

/** A form with its answer beneath; `fields` are the inputs, `label` the button, `danger` styles it as the destructive one. */
export function PartnerForm({ action, partner, hidden, label, danger, children }: {
  action: (state: PartnerState, fd: FormData) => Promise<PartnerState>; partner: string; hidden: Record<string, string>; label: string; danger?: boolean; children?: React.ReactNode;
}) {
  const [state, act, pending] = useActionState<PartnerState, FormData>(action, {});
  return (
    <form action={act} className="space-y-2">
      <input type="hidden" name="partner" value={partner} />
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <Button type="submit" variant={danger ? "destructive" : "outline"} disabled={pending} className="min-h-11 md:min-h-8">{pending ? "Working…" : label}</Button>
      <div role="status" aria-live="polite">
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.message && <p className="text-sm text-muted-foreground">{state.message}</p>}
        {state.word && <p className="mt-1 break-all rounded-md border border-border bg-muted p-2 font-mono text-base" data-testid="access-word">{state.word}</p>}
      </div>
    </form>
  );
}
