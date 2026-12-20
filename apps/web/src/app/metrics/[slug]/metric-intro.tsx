"use client";
// GLOSSARY: Metric. The one-line entry under a Metric's title: its description at reading size, clamped to two lines with
// a More / Less toggle, so the title stays the one big thing and the tags and tabs follow without a gap.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The Metric's description, two lines unless opened; the toggle shows only where text is actually cut. */
export function MetricDescription({ text }: { text: string }) {
  const el = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const p = el.current;
    if (!p || open) return;
    const measure = () => setCut(p.scrollHeight > p.clientHeight + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [text, open]);
  return (
    <div className="-mt-2 mb-2 max-w-[65ch]">
      <p ref={el} className={cn("text-sm text-muted-foreground [overflow-wrap:anywhere] sm:text-base", !open && "line-clamp-2")}>{text}</p>
      {(cut || open) && (
        <Button type="button" variant="link" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="-ml-2.5 min-h-11 md:min-h-8">{open ? "Less" : "More"}</Button>
      )}
    </div>
  );
}
