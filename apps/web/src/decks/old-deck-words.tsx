// A Deck made with the old editor (GLOSSARY: Deck; spec 0069): Ziffr says so and lists the words typed on its slides.
// Visibility: it is given only words the core cut for this reader (old-deck.ts); no document, number or Metric id.
import type { OldDeckSlide } from "@ziffr/core/old-deck";

/** The notice and the typed words, slide by slide. `left` counts slides this reader is not given. */
export function OldDeckWords({ name, slides, left = 0 }: { name: string; slides: OldDeckSlide[]; left?: number }) {
  return (
    <div className="min-w-0 break-words">
      <h1 className="text-xl font-semibold">{name}</h1>
      <p className="mt-2 text-sm">This deck was made with the old editor, which Ziffr no longer has. Its slides cannot be shown. The words typed on them are below.</p>
      {left > 0 && <p className="mt-3 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-3 text-sm">{left === 1 ? "1 slide is left out" : `${left} slides are left out`}: you cannot see all of its numbers.</p>}
      {slides.length === 0 && <p className="mt-4 text-sm text-muted-foreground">There are no typed words to list.</p>}
      <ol className="mt-4 space-y-3">
        {slides.map((s, i) => (
          <li key={i} className="rounded-[var(--radius-card)] border border-border p-4 text-sm">
            {s.title && <h2 className="font-medium">{s.title}</h2>}
            {s.lines.map((l, j) => <p key={j} className="mt-1">{l}</p>)}
          </li>
        ))}
      </ol>
    </div>
  );
}
