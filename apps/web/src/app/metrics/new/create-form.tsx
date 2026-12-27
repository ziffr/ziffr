"use client";
// The new-Metric form's element (GLOSSARY: Metric). With extra settings chosen (extra-settings.tsx), a refusal is shown
// above the form and everything typed stays; without them the form posts as a plain server action, as it always has.
import { useState, useTransition } from "react";
import { isActionError, type ActionError, UNEXPECTED } from "@/lib/action-error";

/** `action` creates the Metric and redirects, or answers why not. */
export function CreateForm({ action, children, className }: { action: (form: FormData) => Promise<ActionError | void>; children: React.ReactNode; className?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <form
      className={className}
      aria-busy={busy}
      action={action as (form: FormData) => Promise<void>}
      onSubmit={(e) => {
        const data = new FormData(e.currentTarget);
        if (!data.get("settings")) return;
        e.preventDefault();
        if (busy) return;
        start(async () => {
          setError(null);
          try {
            const answer = await action(data);
            if (isActionError(answer)) setError(answer.error);
          } catch (thrown) {
            // A redirect is how the action says it is done; Next.js needs it to pass through.
            if ((thrown as { digest?: string }).digest?.startsWith("NEXT_")) throw thrown;
            setError(UNEXPECTED);
          }
        });
      }}
    >
      {busy && <p role="status" className="text-sm text-muted-foreground">Creating…</p>}
      {error && <p role="alert" className="rounded-[var(--radius-card)] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {children}
    </form>
  );
}
