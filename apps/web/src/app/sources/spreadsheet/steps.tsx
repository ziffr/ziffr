"use client";
// The three steps of reading numbers from a file (spec 0147; GLOSSARY: Spreadsheet Source), and the browser's Back going
// one step back instead of leaving.
import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const STEPS = ["Choose your file", "Show us the number", "Check and save"];

/** The stepper: done steps with a check mark, the current one filled. */
export function Stepper({ at }: { at: 1 | 2 | 3 }) {
  return (
    <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Steps">
      {STEPS.map((name, i) => (
        <li key={name} className={cn("flex items-center gap-2", i + 1 === at ? "font-semibold" : "text-muted-foreground")} aria-current={i + 1 === at ? "step" : undefined}>
          <span className={cn("flex size-6 items-center justify-center rounded-full border text-xs", i + 1 === at && "border-foreground bg-foreground text-background")}>
            {i + 1 < at ? <Check aria-hidden className="size-3.5" /> : i + 1}
          </span>
          {name}
        </li>
      ))}
    </ol>
  );
}

/** Keeps one history entry per step: going forward adds entries, the browser's Back calls `onBack` with the step to show
 * (0 is the first step of the page), and going back in the screen removes the entries again. */
export function useBackStep(step: number, onBack: (to: number) => void) {
  const pushed = useRef(0);
  const ours = useRef(false);
  const back = useRef(onBack);
  useEffect(() => { back.current = onBack; });
  useEffect(() => {
    const popped = (e: PopStateEvent) => {
      if (ours.current) { ours.current = false; return; }
      const to = Number((e.state as { ziffrStep?: number } | null)?.ziffrStep ?? 0);
      if (to < pushed.current) { pushed.current = to; back.current(to); }
    };
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, []);
  useEffect(() => {
    if (step > pushed.current) {
      while (pushed.current < step) { pushed.current += 1; window.history.pushState({ ziffrStep: pushed.current }, ""); }
    } else if (step < pushed.current) {
      const by = step - pushed.current;
      pushed.current = step;
      ours.current = true;
      window.history.go(by);
    }
  }, [step]);
}
