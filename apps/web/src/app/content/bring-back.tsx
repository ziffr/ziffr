"use client";
// GLOSSARY: Content, Archived Dashboard. "Bring back" on an archived Dashboard or Deck in a Member's "My content"; Owners and
// Admins use the bulk bar. The core checks that it is the person's own.
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { archiveTicked } from "./actions";

/** The button for one archived item, with the reason when it did not work. */
export function BringBack({ kind, id, name }: { kind: string; id: number; name: string }) {
  const [said, setSaid] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-2 sm:min-h-9" disabled={pending} aria-label={`Bring back ${name}`}
        onClick={() => start(async () => {
          const r = await archiveTicked([{ kind, id }], false);
          setSaid("error" in r ? r.error : r.done ? "" : r.results[0]?.message ?? "");
        })}>
        Bring back
      </Button>
      {said && <span role="status" className="text-xs">{said}</span>}
    </>
  );
}
