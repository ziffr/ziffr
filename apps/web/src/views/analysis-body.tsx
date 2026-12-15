"use client";
// A pinned analysis drawn in a Widget (GLOSSARY: Pinned Analysis, Analysis, Takeaway, Offered Metric; spec 0100 ticket 7b). The Widget
// stores only the recipe; here the result is worked out again from the data this viewer was given, by the same Method code as the
// Analysis Canvas, and drawn by the same result parts (chart, then words), read-only. What the viewer was not given is not in the data,
// so a result over a Metric they may not see, or an Offer that was never theirs, is "Not available" in one set of words. Only an input
// whose Offer ended and that a member was told so about may drop out ("n of m inputs used").
import type { CanvasData, Widget } from "@ziffr/core/types";
import { overlayData } from "@ziffr/core/offered-overlay";
import { NOT_AVAILABLE_SAVED } from "@ziffr/core/offered-saved-analysis";
import { ANALYSIS_NOT_INCLUDED } from "@ziffr/core/analyses-list";
import { STANDING_ENTRY, isKeptNow, keptWords, readKept, readPinned, type PinnedRead, type PinnedRecipe, readRecipe, recipeMetricIds } from "@ziffr/core/pinned-analysis";
import { StandingBody } from "@/views/standing-body";
import { TakeawayView } from "@/components/takeaway-view";
import { ResultCharts } from "@/views/result";
import { useId, useMemo, type ReactNode } from "react";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";

/** The result of a pinned analysis as a Widget draws it: its chart, then its words, then (for Offered Metrics) who offered them. The Analysis Canvas draws its answers with this very part inside the same card, so a result looks like the Widget it becomes. `foot` goes at the end. */
export function AnalysisResult({ takeaway, words, style, yearStart, sources = [], foot, picture }: { takeaway: Takeaway; words: string; style: NumberStyle; yearStart: YearStart; sources?: string[]; foot?: ReactNode; /** The chart, when the caller draws it itself; else the usual one. */ picture?: ReactNode }) {
  return (
    <div className="h-full min-h-0 space-y-2 overflow-y-auto p-3">
      {picture ?? <div data-result-chart><ResultCharts chart={takeaway.chart} describedBy={words} style={style} yearStart={yearStart} /></div>}
      <TakeawayView id={words} takeaway={takeaway} />
      {sources.length > 0 && <p className="break-words text-[11px] text-muted-foreground print:hidden">Offered by {sources.join(", ")}</p>}
      {foot}
    </div>
  );
}

const quiet = (words: string) => <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{words}</div>;

/** The body of a pinned-analysis Widget: the recipe worked out over `data`, or the one plain "Not available". */
export function AnalysisBody({ widget, data, forPerson = false }: { widget: Pick<Widget, "settings">; data: CanvasData; /** True only on a signed-in person's own screen (any non-read-only frame: dashboard, front page, Present without a link, Themes): a pinned standing is asked of the server for them and for nobody else. */ forPerson?: boolean }) {
  const words = useId();
  const read = useMemo((): { standing: PinnedRecipe } | { problem: string } | { kept: NonNullable<ReturnType<typeof readKept>> } | { run: PinnedRead; sources: string[]; data: CanvasData } | null => {
    const recipe = readRecipe(widget.settings.analysis);
    if (!recipe) return null;
    // A pinned standing is worked out on the server (the paid feature); the data this viewer was given is not its input.
    if (recipe.entry === STANDING_ENTRY) return { standing: recipe };
    const ids = recipeMetricIds(recipe);
    // A paid question saved while the plan allowed it is drawn as saved, dated, and not worked out again (spec 0116). The server sends the kept
    // result only to the person who saved it (decision 4: never to a link, Snapshot, deck or another viewer), so anyone else has none here and
    // gets the plan sentence. The server also sends it to the saver only while they still see every Metric in it; the check below is a second line, not the cut.
    if (isKeptNow(recipe, data.plan)) {
      const kept = readKept(widget.settings.analysis);
      if (!ids.every((id) => data.metrics.some((m) => m.id === id))) return { problem: NOT_AVAILABLE_SAVED };
      return kept ? { kept } : { problem: ANALYSIS_NOT_INCLUDED };
    }
    const over = overlayData(data, ids.filter((id) => data.offered?.[id]));
    if (over.problem) return { problem: over.problem };
    // Only an Offer that ended and that this member was told about may be left out; the tile says so to no one else.
    const droppable = new Set(ids.filter((id) => data.offered?.[id]?.state === "no_longer_available"));
    return { run: readPinned(over.data, recipe, droppable), sources: over.sources, data: over.data };
  }, [widget.settings.analysis, data]);
  if (!read) return quiet(NOT_AVAILABLE_SAVED);
  if ("standing" in read) return <StandingBody recipe={read.standing} forPerson={forPerson} />;
  if ("problem" in read) return quiet(read.problem!);
  if ("kept" in read) {
    return <AnalysisResult takeaway={read.kept.takeaway} words={words} style={data.numberStyle} yearStart={data.yearStart} foot={<p className="text-[11px] text-muted-foreground">{keptWords(read.kept.on)}</p>} />;
  }
  if (!read.run.ok) return quiet(read.run.message);
  const { takeaway } = read.run;
  return <AnalysisResult takeaway={takeaway} words={words} style={read.data.numberStyle} yearStart={read.data.yearStart} sources={read.sources} />;
}
