"use client";
// A pinned peer standing drawn in a Widget (GLOSSARY: Peer standing, Pinned Analysis, Peers, Offered Metric; spec 0097, ticket 5). The Widget
// keeps only the picks and the day; here the answer is asked of the server for the person who has the dashboard open, every time, so the
// gate, the person's sight, the live Offers and the rule that only final values count are the server's, not this file's. Nothing of the
// answer is kept in the browser or the Widget. A frame that is not a person's own screen (a link, a slide, a preview) asks nothing and
// says "Not available", the words of a result nobody may see.
import { useEffect, useId, useState } from "react";
import type { PinnedRecipe } from "@ziffr/core/pinned-analysis";
import { NOT_AVAILABLE_SAVED } from "@ziffr/core/offered-saved-analysis";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { TakeawayView } from "@/components/takeaway-view";
import { ResultCharts } from "@/views/result";

type Shown = { takeaway: Takeaway; style: NumberStyle; yearStart: YearStart } | { message: string };
const quiet = (words: string) => <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{words}</div>;

/** The body of a pinned standing: asked of the server for this person, or "Not available" where nobody is asking for themselves. */
export function StandingBody({ recipe, forPerson }: { recipe: PinnedRecipe; forPerson: boolean }) {
  const words = useId();
  const [shown, setShown] = useState<Shown | null>(null);
  const key = JSON.stringify(recipe);
  useEffect(() => {
    if (!forPerson) return;
    let current = true;
    const r = JSON.parse(key) as PinnedRecipe;
    // Loaded when a standing is actually shown, so the many views that only draw other widgets never pull the server action in.
    import("@/app/picker-actions").then((m) => m.standingRun({ peers: r.slots.peers, on: r.settings.on })).then(
      (res) => { if (current) setShown(res.ok ? { takeaway: res.takeaway, style: res.style, yearStart: res.yearStart } : { message: res.message }); },
      () => { if (current) setShown({ message: NOT_AVAILABLE_SAVED }); },
    );
    return () => { current = false; };
  }, [key, forPerson]);
  if (!forPerson) return quiet(NOT_AVAILABLE_SAVED);
  if (!shown) return <div aria-busy="true" aria-label="Loading values" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  if ("message" in shown) return quiet(shown.message);
  return (
    <div className="h-full min-h-0 space-y-2 overflow-y-auto p-3">
      <div data-result-chart><ResultCharts chart={shown.takeaway.chart} describedBy={words} style={shown.style} yearStart={shown.yearStart} /></div>
      <TakeawayView id={words} takeaway={shown.takeaway} />
    </div>
  );
}
