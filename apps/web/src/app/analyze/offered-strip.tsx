"use client";
// Offered Metrics on the Analysis Canvas (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 9): what a person has taken in from another
// team, with "No longer available" where the Offer has ended (no name: the Metric is no longer theirs to see), and what they may add.
// Drawn only when the core sent something, which it does only while Offers are on and only for a person for themselves.
import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OfferedCanvasView } from "@ziffr/core/offered-canvas";
import { Button } from "@/components/ui/button";
import { told } from "@/lib/action-toast";
import { canvasAdd, canvasRemove } from "../canvas-actions";

/** The offered Metrics on the canvas, and a button to add each that may be added. */
export function OfferedStrip({ view }: { view: OfferedCanvasView }) {
  const router = useRouter();
  const [, start] = useTransition();
  // A tap is drawn at once and saved behind it, so the next one never waits (#2838). It only moves what the core already sent from
  // one row to the other; the core decides again when it saves, and the page it sends back is what stays.
  const [shown, expect] = useOptimistic<OfferedCanvasView, (v: OfferedCanvasView) => OfferedCanvasView>(view, (v, step) => step(v));
  if (!shown.onCanvas.length && !shown.addable.length) return null;
  // The save itself draws the page anew; only a refused one (an Offer that has just ended) has to be asked for again.
  const run = (step: (v: OfferedCanvasView) => OfferedCanvasView, save: () => Promise<unknown>) => start(async () => { expect(step); if (told(await save())) router.refresh(); });
  const remove = (id: number) => run((v) => ({ ...v, onCanvas: v.onCanvas.filter((m) => m.id !== id) }), () => canvasRemove(id));
  const add = (m: OfferedCanvasView["addable"][number]) => run(
    (v) => ({ onCanvas: [...v.onCanvas, { ...m, state: "available", explains: false }], addable: v.addable.filter((a) => a.id !== m.id) }),
    () => canvasAdd([m.id]),
  );
  return (
    <section aria-label="From another team" className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">From another team</h2>
      <ul className="flex flex-wrap gap-2">
        {shown.onCanvas.map((m) => (
          <li key={m.id} className="stock flex items-center gap-1.5 rounded-[var(--radius-card)] py-1.5 pr-1.5 pl-2.5 text-sm">
            {m.state === "available" ? <>{m.name} <span className="text-xs text-muted-foreground">{m.source}</span></> : <span className="text-muted-foreground">No longer available</span>}
            <Button type="button" variant="ghost" size="xs" onClick={() => remove(m.id)} aria-label={m.state === "available" ? `Take ${m.name} off the canvas` : "Take it off the canvas"}>Remove</Button>
          </li>
        ))}
      </ul>
      {shown.addable.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {shown.addable.map((m) => (
            <li key={m.id}><Button type="button" variant="outline" size="sm" onClick={() => add(m)} className="max-sm:h-11">Add {m.name} <span className="text-xs text-muted-foreground">from {m.source}</span></Button></li>
          ))}
        </ul>
      )}
    </section>
  );
}
