"use client";
// The Analyze screen of v0.37.0, kept while the new layout is switched off by default (ticket #3180; setting ZIFFR_ANALYZE_LAYOUT). Not changed since; the new layout is one folder up.
// The Analysis Canvas itself (GLOSSARY: Analysis Canvas; the owner's words of 2026-11-27): the large drop area at the top of the page.
// With Metrics on it, their chips with the one to explain, and "Add a Metric" and "Pick a question" at its top right. Empty, it tells a
// person what to do in three numbered steps, with one button, "Add a Metric", and a quiet "See an example", so nobody arrives not
// knowing what the page is for.
import { useState } from "react";
import { FlaskConical, Plus, Trash2, Wand2 } from "lucide-react";
import type { Metric } from "@ziffr/core/types";
import { getDrag, setDrag } from "@/lib/drag";
import type { DropSource } from "@/app/canvas-actions";
import { cn } from "@/lib/utils";
import { CanvasChips } from "./canvas-chips";
import { Button } from "@/components/ui/button";

/** Which list the panel at the side of the canvas shows. */
export type CanvasPanel = "metrics" | "methods";

/** The three steps of an empty canvas, in words. */
const STEPS = ["Add a Metric.", "Pick a question.", "Read the answer."] as const;


/** What a button that opens a panel says about it. `data-opens` is how the focus finds its way back to it. */
type Opens = (kind: CanvasPanel) => { type: "button"; "data-opens": CanvasPanel; "aria-expanded": boolean; "aria-haspopup": "dialog" | undefined; onClick: () => void };

function EmptyCanvas({ opens, onExample }: { opens: Opens; onExample?: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10">
      <p className="mb-5 text-center text-sm text-muted-foreground">Ask about your numbers in everyday words. You need no statistics.</p>
      <ol className="space-y-2 text-left text-sm" aria-label="How it works">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-start gap-3">
            <span aria-hidden className="fig flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-xs">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
      <Button {...opens("metrics")} size="lg" className="mt-6"><Plus aria-hidden /> Add a Metric</Button>
      {onExample && <Button type="button" variant="ghost" size="sm" onClick={onExample} className="mt-2 text-muted-foreground">See an example</Button>}
    </div>
  );
}

/** The canvas: a drop area for Metrics from the Pool (a drag or the + there), their chips, and the empty state. */
export function CanvasBoard({ ms, explainedId, panel, docked, onPanel, onExample, onDrop, onClear, onExplain, onRemove }: { ms: Metric[]; explainedId: number | null; /** The panel that is open. */ panel: CanvasPanel | null; /** The panel stands beside the canvas instead of covering the page. */ docked: boolean; /** A button asked for a panel. */ onPanel: (kind: CanvasPanel) => void; /** Absent when there is no example to show. */ onExample?: () => void; onDrop: (s: DropSource | null) => void; onClear: () => void; onExplain: (id: number) => void; onRemove: (id: number) => void }) {
  const opens: Opens = (kind) => ({ type: "button", "data-opens": kind, "aria-expanded": panel === kind, "aria-haspopup": docked ? undefined : "dialog", onClick: () => onPanel(kind) });
  const [over, setOver] = useState(false);
  const n = ms.length;
  return (
    <div
      data-canvas
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        let s = getDrag();
        try { s = JSON.parse(e.dataTransfer.getData("text/plain")); } catch {}
        setDrag(null);
        onDrop(s);
      }}
      className={cn("desk min-h-72 rounded-[var(--radius-card)] p-4 outline-2 -outline-offset-2", over ? "outline-dashed outline-[var(--foreground)]" : "outline-transparent")}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">
        <FlaskConical className="size-4 text-primary" /> Analysis canvas
        <span className="fig font-normal text-muted-foreground">{n}</span><span className="font-normal text-muted-foreground">metric{n === 1 ? "" : "s"}</span>
        {n > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="lg" onClick={onClear} className="text-muted-foreground"><Trash2 aria-hidden /> Clear</Button>
            <Button {...opens("metrics")} variant="outline" size="lg"><Plus aria-hidden /> Add a Metric</Button>
            <Button {...opens("methods")} size="lg"><Wand2 aria-hidden /> Pick a question</Button>
          </div>
        )}
      </div>
      {n === 0
        ? <EmptyCanvas opens={opens} onExample={onExample} />
        : <CanvasChips ms={ms} explainedId={explainedId} onExplain={onExplain} onRemove={onRemove} />}
    </div>
  );
}
