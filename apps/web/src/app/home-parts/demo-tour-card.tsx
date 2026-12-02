"use client";
// Home's next-step card in Demo Mode (GLOSSARY: Home, Demo Mode): leads through the guided tour, one step at a time. What
// the visitor ticked off is remembered in this browser only, as the floating tour did; nothing goes to the server.
import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, Circle, Compass } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { tourKey, tourSteps } from "@/lib/demo-tour-steps";
import { cn } from "@/lib/utils";

/** The demo's next step with Open and Done, and all steps below it on request; gone when every step is done. */
export function DemoTourCard({ guest, changes }: { guest: boolean; changes: boolean }) {
  const steps = tourSteps(guest, changes);
  const key = tourKey(guest);
  const [done, setDone] = useState<boolean[]>(steps.map(() => false));
  const [all, setAll] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? "null");
      if (s && Array.isArray(s.done) && s.done.length === steps.length) setDone(s.done.map(Boolean));
    } catch {}
    setReady(true);
    // The steps are fixed for a visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const save = (d: boolean[]) => {
    setDone(d);
    try { localStorage.setItem(key, JSON.stringify({ done: d, open: false, small: true })); } catch {}
  };
  const next = done.findIndex((d) => !d);
  // Drawn once the browser has been asked, so a step that is done never flashes up first.
  if (!ready || next === -1) return null;
  const step = steps[next];
  const count = done.filter(Boolean).length;
  return (
    <Card role="region" aria-label="Guided tour" className="gap-3 py-4 max-sm:order-2 max-sm:py-2">
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium uppercase max-sm:hidden tracking-wide text-muted-foreground"><Compass aria-hidden className="size-4 text-primary" />Guided tour <span className="font-normal normal-case tracking-normal">{count} of {steps.length} done</span></div>
        <div>
          <h2 className="text-base font-semibold">{next + 1}. {step.title}</h2>
          <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground max-sm:hidden">{step.body}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={step.href} className={cn(buttonVariants(), "max-sm:h-11")}>Open</Link>
          <Button variant="outline" className="max-sm:h-11" onClick={() => save(done.map((d, j) => (j === next ? true : d)))}>Done, next step</Button>
          <Button variant="ghost" className="max-sm:h-11" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Hide the steps" : "All steps"}</Button>
        </div>
        {all && (
          <ol className="space-y-1 border-t pt-2">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-2 rounded-lg p-1">
                <Button variant="ghost" size="icon-xs" className="mt-0.5 max-sm:size-11" aria-label={done[i] ? `Mark “${s.title}” not done` : `Mark “${s.title}” done`} onClick={() => save(done.map((d, j) => (j === i ? !d : d)))}>
                  {done[i] ? <CheckCircle2 className="size-4 text-good" /> : <Circle className="size-4 text-muted-foreground" />}
                </Button>
                <Link href={s.href} className="min-w-0 py-1 text-sm">
                  <span className={done[i] ? "text-muted-foreground line-through" : "font-medium"}>{i + 1}. {s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.body}</span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
