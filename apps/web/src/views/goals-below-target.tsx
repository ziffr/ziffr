// Below target (GLOSSARY: Below target, Goal, Target Range, Rating, Step, Scale; spec 0124 section 5): only the Goals whose latest Step has not reached their Target,
// worst first. Each row names the Goal (it opens the Metric page), says "n Steps short" in words (Steps on the Scale, never a percentage), tells the Target and the
// Step now, and draws the Scale as a small bar whose segments flex to the width (a 12-Step Scale fits), the target Step ticked above and today's Step ringed. A line
// counts the Goals with no Target and the ones that met it; Not applicable and "no check-in yet" are left out and said. Every word is text (names and labels are
// untrusted). On a live dashboard the facts are asked of the server for this person; a View Link, Snapshot or deck draws the Ratings it was given with the same pure roll-up.
// On a narrow widget "n Steps short" stands under the name, on a wide one beside it (a container query, so it follows the widget, not the screen).
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CanvasData, Metric, Widget } from "@ziffr/core/types";
import { rollUpBelowTarget, stepsShortWords, type BelowTargetFacts } from "@ziffr/core/goals-below-target-rollup";
import { ScaleBar } from "@/components/scale-bar";

const goalsWord = (n: number) => `${n} ${n === 1 ? "Goal" : "Goals"}`;

/** The line that counts the Goals that are not in the list: no Target ("3 Goals have no target") and the ones that met it. Counts only, never a name. */
export function countsLine(f: Pick<BelowTargetFacts, "noTarget" | "met">): string | null {
  const parts = [f.noTarget ? `${goalsWord(f.noTarget)} ${f.noTarget === 1 ? "has" : "have"} no target` : "", f.met ? `${f.met} with a target ${f.met === 1 ? "is" : "are"} met` : ""].filter(Boolean);
  return parts.length ? `${parts.join("; ")}.` : null;
}

/** The line about what is left out of the list, or null when nothing is. */
export function leftOutLine(left: BelowTargetFacts["left"]): string | null {
  const parts = [left.notApplicable ? `${left.notApplicable} not applicable` : "", left.noCheckIn ? `${left.noCheckIn} with no check-in yet` : ""].filter(Boolean);
  return parts.length ? `Not judged: ${parts.join(", ")}.` : null;
}

/** The Goals below target drawn from facts already read for this person. */
export function GoalsBelowTargetFactsView({ facts }: { facts: BelowTargetFacts }) {
  const counts = countsLine(facts);
  const left = leftOutLine(facts.left);
  const withTarget = facts.below + facts.met;
  return (
    <div className="@container flex h-full min-w-0 flex-col gap-2 overflow-y-auto p-3 widget-text-sm" data-testid="goals-below-target">
      {withTarget > 0 && <p className="widget-text-xs text-muted-foreground" data-testid="goals-below-target-summary">{facts.below} of {goalsWord(withTarget)} with a target {facts.below === 1 ? "is" : "are"} below it.</p>}
      {facts.rows.length === 0 && <p className="text-muted-foreground" data-testid="goals-below-target-none">{withTarget > 0 ? "No Goal is below its target." : "No Goal with a target to judge yet."}</p>}
      <ul className="flex flex-col">
        {facts.rows.map((r) => {
          const bad = r.scale.steps.find((s) => s.value === r.current)?.tone === "bad"; // the tone is the one stepTone gave the Step
          return (
            <li key={r.id} className="border-t border-border first:border-t-0">
              <Link href={`/metrics/${encodeURIComponent(r.slug)}`} className="flex min-h-11 flex-col gap-1 rounded-[var(--radius-control)] px-1 py-2 hover:bg-muted/50">
                <span className="flex min-w-0 flex-col gap-0.5 @sm:flex-row @sm:items-baseline @sm:justify-between @sm:gap-3">
                  <span className="min-w-0 break-words font-semibold">{r.name}</span>
                  <span className={`shrink-0 text-[13px] font-semibold ${bad ? "text-bad" : "text-foreground"}`} data-testid="goals-below-target-short">{stepsShortWords(r.stepsShort)}</span>
                </span>
                <span className="break-words text-[13px] text-muted-foreground">Target: {r.targetWords} · now {r.nowWords}</span>
                <ScaleBar view={r.scale} current={r.current} now={r.nowWords} ends={false} target={{ step: r.target, words: r.targetWords }} className="mt-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
      {facts.more > 0 && <p className="widget-text-xs text-muted-foreground">{facts.more} more Goals below target that you can see are not shown here.</p>}
      {counts && <p className="widget-text-xs text-muted-foreground" data-testid="goals-below-target-counts">{counts}</p>}
      {left && <p className="widget-text-xs text-muted-foreground" data-testid="goals-below-target-left-out">{left}</p>}
    </div>
  );
}

/** The Below target widget: asked of the server on a live dashboard, drawn from the page's own data elsewhere. */
export function GoalsBelowTarget({ widget, data, forPerson }: { widget: Pick<Widget, "metric_ids" | "settings">; data: CanvasData; forPerson?: boolean }) {
  const all = widget.settings.ratingSource === "all";
  const key = all ? "all=1" : `ids=${widget.metric_ids.join(",")}`;
  const [asked, setAsked] = useState<{ key: string; facts: BelowTargetFacts } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!forPerson) return;
    let live = true;
    setFailed(false);
    fetch(`/api/canvas/goals-below-target?${key}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("refused"))))
      .then((facts: BelowTargetFacts) => { if (live) setAsked({ key, facts }); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [forPerson, key]);
  const local = useMemo(() => {
    const ratings = data.metrics.filter((m: Metric) => m.kind === "rating" && !m.archived_at && (all ? !m.hidden_from_lists : widget.metric_ids.includes(m.id)));
    return rollUpBelowTarget(ratings, data.series);
  }, [data, all, widget.metric_ids]);
  if (!forPerson) return <GoalsBelowTargetFactsView facts={local} />;
  if (failed) return <p className="p-3 widget-text-sm text-muted-foreground">The Goals could not be loaded. Try again in a moment.</p>;
  if (!asked || asked.key !== key) return <div aria-busy="true" aria-label="Loading Goals" className="h-full min-h-16 w-full animate-pulse rounded-[var(--radius-control)] bg-muted/40" />;
  return <GoalsBelowTargetFactsView facts={asked.facts} />;
}
