"use client";
// The Actions and notes about a Widget's Metrics (GLOSSARY: Action, Question, Task, Value Note, Slide-over): the chat mark in a
// Widget's header opens them beside the page, with `?panel=actions-<slug>[,<slug>]` as the direct URL. Each row opens the
// Action's own page, where it is answered; a note leads to its Metric. The list is read on open by a server action that returns only what this
// person may read.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { metricActions } from "@/app/metric-actions-actions";
import type { MetricActionRow, MetricNoteRow } from "@ziffr/core/metric-actions";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import { isActionError } from "@/lib/action-error";
import { actionsPanel, useOpenPanel, writePanel } from "@/lib/panel-param";
import { Button } from "@/components/ui/button";
import { LoadFailure } from "@/components/load-failure";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const PREFIX = actionsPanel([]);
const MOST_SLUGS = 12;

/** Whether the address is a View Link page (/v/<token>), where nobody is signed in. */
export const isViewLinkPath = (path: string | null) => path === "/v" || (path ?? "").startsWith("/v/");

type Load = { state: "loading" } | { state: "refused"; words: string } | { state: "failed"; error: unknown } | { state: "ready"; rows: MetricActionRow[]; notes: MetricNoteRow[]; moreNotes: boolean };

function Panel({ slugs }: { slugs: string[] }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const key = slugs.join(",");
  // Counts the presses of "Try again", each of which reads once more.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    metricActions(key.split(",")).then((r) => live && setLoad(isActionError(r) ? { state: "refused", words: r.error } : { state: "ready", rows: r.actions, notes: r.notes, moreNotes: r.moreNotes })).catch((error: unknown) => live && setLoad({ state: "failed", error }));
    return () => { live = false; };
  }, [key, tries]);
  const retry = () => { setLoad({ state: "loading" }); setTries((n) => n + 1); };
  const several = slugs.length > 1;
  const named = load.state === "ready" ? [...new Set([...load.rows, ...load.notes].map((a) => a.metric.name))].join(", ") : "";
  return (
    <>
      <SheetHeader>
        <SheetTitle>Questions, tasks and notes</SheetTitle>
        <SheetDescription>{named || "About this widget's metrics"}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 pb-4">
        {load.state === "loading" && <p className="text-sm text-muted-foreground" aria-live="polite">Loading…</p>}
        {load.state === "refused" && <p className="text-sm">{load.words}</p>}
        {load.state === "failed" && <LoadFailure error={load.error} words="The list did not load." onRetry={retry} />}
        {load.state === "ready" && load.rows.length + load.notes.length === 0 && <p className="text-sm text-muted-foreground">Nothing is open for you to see.</p>}
        {load.state === "ready" && load.rows.length > 0 && (
          <ul className="divide-y divide-border">
            {load.rows.map((a) => (
              <li key={a.id}>
                <Link href={`/actions/${a.id}`} className="block py-2.5 text-sm outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="block font-medium">{a.isApproval ? approvalQuestionForWeb(a.question) : a.question}</span>
                  <span className="block text-xs text-muted-foreground">
                    {a.kind === "task" ? "Task" : "Question"}, {a.status === "answered" ? "answered" : "open"}{several ? `, ${a.metric.name}` : ""}, {a.periodLabel}{a.assigneeName ? `, for ${a.assigneeName}` : ""}{a.dueDate ? `, due ${a.dueDate}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {load.state === "ready" && load.notes.length > 0 && (
          <section aria-labelledby="panel-notes">
            <h3 id="panel-notes" className="text-xs font-medium text-muted-foreground">Notes</h3>
            <ul className="divide-y divide-border">
              {load.notes.map((n) => (
                <li key={n.id}>
                  <Link href={`/metrics/${n.metric.slug}`} className="block py-2.5 text-sm outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="block [overflow-wrap:anywhere]">{n.words}</span>
                    <span className="block text-xs text-muted-foreground">{n.author}{several ? `, ${n.metric.name}` : ""}, {n.periodLabel}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {load.moreNotes && <p className="py-2 text-xs text-muted-foreground">Only the newest {load.notes.length} notes are shown. Open a metric to read more.</p>}
          </section>
        )}
      </div>
    </>
  );
}

/** Opens the Actions about these Metrics (by slug) through the address; the host below draws them. */
function openMetricActions(slugs: string[]) {
  writePanel(actionsPanel(slugs));
}

/** The Actions panel, once per page (in the app shell): open whenever the address names it. */
export function MetricActionsHost() {
  const panel = useOpenPanel();
  // A View Link page has no signed-in person: the call would send the viewer to sign in, so the panel stays shut there.
  const open = !isViewLinkPath(usePathname());
  const wanted = open && panel?.startsWith(PREFIX) ? panel.slice(PREFIX.length).split(",").filter(Boolean).slice(0, MOST_SLUGS) : [];
  const wantedKey = wanted.join(",");
  // Kept after closing so the panel slides out with its content instead of emptying first.
  const [shown, setShown] = useState<string[]>([]);
  useEffect(() => { if (wantedKey) setShown(wantedKey.split(",")); }, [wantedKey]);
  if (!shown.length) return null;
  return (
    <Sheet open={wantedKey !== ""} onOpenChange={(o) => { if (!o) writePanel(null); }}>
      <SheetContent>
        <Panel key={shown.join(",")} slugs={shown} />
      </SheetContent>
    </Sheet>
  );
}

/** The chat mark in a Widget's header: how many open Questions and Tasks and how many notes there are, as a button that
 * opens the panel. Nothing where there is neither. */
export function OpenActionsButton({ slugs, actions, notes = 0, about }: { slugs: string[]; actions: number; notes?: number; about: string }) {
  if (!actions && !notes) return null;
  const said = [actions && `${actions} open ${actions === 1 ? "question or task" : "questions or tasks"}`, notes && `${notes} ${notes === 1 ? "note" : "notes"}`].filter(Boolean).join(" and ");
  const label = `${said} for ${about}`;
  return (
    <Button type="button" variant="ghost" size="xs" title={label} aria-label={label} onClick={(e) => { e.stopPropagation(); openMetricActions(slugs); }} onMouseDown={(e) => e.stopPropagation()} className="widget-text-xs h-auto shrink-0 px-1 font-normal text-muted-foreground max-md:min-h-11 max-md:min-w-11 max-md:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-[420px]:order-3">
      <MessageSquare aria-hidden className="size-[1.15em]" /><span className="fig">{actions + notes}</span>
    </Button>
  );
}
