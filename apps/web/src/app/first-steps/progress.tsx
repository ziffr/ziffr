// The chapters as a bar above a First Steps screen (spec 0151; GLOSSARY: First Steps): done, current and still to come.
// A finished chapter that can be changed is a button.
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One chapter of the bar. */
export type Chapter = { title: string; short: string; onOpen?: () => void };

/** The bar. `current` is the index of the open chapter. */
export function Progress({ chapters, current }: { chapters: Chapter[]; current: number }) {
  return (
    <ol aria-label="Chapters" className="flex gap-2">
      {/* A button centres its content by itself, which would set a finished chapter lower than the others. */}
      {chapters.map((c, i) => {
        const done = i < current;
        const label = (
          <>
            <span aria-hidden className={cn("block h-1 rounded-full", done ? "bg-primary/50" : i === current ? "bg-primary" : "bg-border")} />
            <span className={cn("mt-1.5 block truncate text-xs", i === current ? "font-semibold" : "text-muted-foreground")}>
              <span aria-hidden className="sm:hidden">{c.short}</span>
              <span className="sr-only sm:not-sr-only">{c.title}</span>
              {done && <span className="sr-only">, done</span>}
            </span>
          </>
        );
        return (
          <li key={c.title} aria-current={i === current ? "step" : undefined} className="min-w-0 flex-1">
            {done && c.onOpen ? <Button type="button" variant="ghost" className="flex h-auto min-h-11 w-full flex-col items-stretch justify-start gap-0 border-0 px-0 py-0 text-left font-normal hover:bg-transparent" onClick={c.onOpen}>{label}</Button> : <div className="min-h-11">{label}</div>}
          </li>
        );
      })}
    </ol>
  );
}
