"use client";
// Offered Metrics on the Analysis Canvas (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 9): what a person has taken in from another
// team, with "No longer available" where the Offer has ended (no name: the Metric is no longer theirs to see), and what they may add.
// Drawn only when the core sent something, which it does only while Offers are on and only for a person for themselves.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OfferedCanvasView } from "@ziffr/core/offered-canvas";
import { Button } from "@/components/ui/button";
import { canvasAdd, canvasRemove } from "../canvas-actions";

/** The offered Metrics on the canvas, and a button to add each that may be added. */
export function OfferedStrip({ view }: { view: OfferedCanvasView }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!view.onCanvas.length && !view.addable.length) return null;
  const run = (go: () => Promise<unknown>) => start(async () => { await go(); router.refresh(); });
  return (
    <section aria-label="From another team" className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">From another team</h2>
      <ul className="flex flex-wrap gap-2">
        {view.onCanvas.map((m) => (
          <li key={m.id} className="stock flex items-center gap-1.5 rounded-[var(--radius-card)] py-1.5 pr-1.5 pl-2.5 text-sm">
            {m.state === "available" ? <>{m.name} <span className="text-xs text-muted-foreground">{m.source}</span></> : <span className="text-muted-foreground">No longer available</span>}
            <Button type="button" variant="ghost" size="xs" disabled={pending} onClick={() => run(() => canvasRemove(m.id))} aria-label={m.state === "available" ? `Take ${m.name} off the canvas` : "Take it off the canvas"}>Remove</Button>
          </li>
        ))}
      </ul>
      {view.addable.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {view.addable.map((m) => (
            <li key={m.id}><Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => canvasAdd([m.id]))} className="max-sm:h-11">Add {m.name} <span className="text-xs text-muted-foreground">from {m.source}</span></Button></li>
          ))}
        </ul>
      )}
    </section>
  );
}
