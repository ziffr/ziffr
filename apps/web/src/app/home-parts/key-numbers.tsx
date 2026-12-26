// Home's "Key numbers" (GLOSSARY: Home, Pinned Metric, Widget): up to six cards, each the same Widget a Dashboard draws, only
// smaller, with nothing to edit; a pinned card has a ⋯ menu (Show as, Quick look, Open, Unpin). The core's `keyNumbers` chose the View of each Metric and returned only what these
// cards draw; nothing here decides who may see what, and nothing here asks the server again. One card across on a phone, where
// two would be too narrow to read a chart, two on a tablet, three on a wide screen. Each card is marked `data-compact`: the
// Widgets then say less (one short line, no footnotes) and bars and the usual range show the latest value large.
import Link from "next/link";
import type { KeyNumber, KeyNumbers } from "@ziffr/core/home-key-numbers";
import type { CanvasData } from "@ziffr/core/types";
import { PinMenu } from "./pin-menu";
import { LinkPressed } from "@/components/link-pressed";
import { ReadOnlyFrame } from "@/components/read-only-frame";

/** One card. The whole card opens its Metric; the Progress against target card opens the first of its Ratings. */
function KeyCard({ r, data, readOnly }: { r: KeyNumber; data: CanvasData; readOnly: boolean }) {
  return (
    <li className="relative h-[12.5rem] min-w-0" data-compact="">
      {/* The demo saves nothing, so it offers no menu, as the Metric's page offers no pin there. */}
      <ReadOnlyFrame widget={r.widget} data={data} action={!readOnly && r.pins && <PinMenu pins={r.pins} show={r.show} />} />
      <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="absolute inset-0 rounded-[var(--radius-card)]"><span className="sr-only">{r.name}</span><LinkPressed /></Link>
    </li>
  );
}

/** The cards. Nothing is drawn when there is no number to show; a pinned Metric shows even before its first value. */
export function KeyNumbersSection({ numbers, readOnly = false }: { numbers: KeyNumbers; readOnly?: boolean }) {
  // Without a pin, a Metric with no value yet says nothing a Next step card has not said.
  const rows = numbers.heading === "pinned" ? numbers.rows : numbers.rows.filter((r) => r.hasValue);
  if (!rows.length) return null;
  return (
    <section aria-labelledby="key-numbers-heading" className="space-y-2">
      <h2 id="key-numbers-heading" className={numbers.heading === "recent" ? "text-sm font-semibold text-muted-foreground" : "sr-only"}>{numbers.heading === "recent" ? "Recently updated" : "Key numbers"}</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
        {rows.map((r) => <KeyCard key={r.slug} r={r} data={numbers.data} readOnly={readOnly} />)}
      </ul>
    </section>
  );
}
