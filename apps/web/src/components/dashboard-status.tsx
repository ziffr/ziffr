"use client";
// A Dashboard's status panel (GLOSSARY: Dashboard status, Slide-over): every Metric on the Dashboard with how it stands,
// the ones needing attention first, with `?panel=status` as the direct URL. A Metric opens its quick look in the same
// panel, with a way back. The core decides what this person is shown; only signed-in screens have the button.
import { useEffect, useState } from "react";
import { AlertTriangle, Check, CircleDashed, Clock, Hourglass, ListChecks, type LucideIcon } from "lucide-react";
import type { StatusKind, StatusRow } from "@ziffr/core/dashboard-status";
import { dashboardStatusList } from "@/app/quick-look-actions";
import { LoadFailure } from "@/components/load-failure";
import { QuickLookPanel } from "@/components/metric-quick-look";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { isActionError } from "@/lib/action-error";
import { UpdateRequest } from "@/components/update-request";
import { usePanel } from "@/lib/panel-param";
import { cn } from "@/lib/utils";

const LOOKS: Record<StatusKind, { icon: LucideIcon; tone: string }> = {
  late: { icon: AlertTriangle, tone: "text-destructive" },
  missing: { icon: CircleDashed, tone: "text-destructive" },
  approval: { icon: Hourglass, tone: "text-foreground" },
  not_due: { icon: Clock, tone: "text-muted-foreground" },
  so_far: { icon: Clock, tone: "text-muted-foreground" },
  none: { icon: CircleDashed, tone: "text-muted-foreground" },
  in: { icon: Check, tone: "text-muted-foreground" },
  archived: { icon: CircleDashed, tone: "text-muted-foreground" },
};

type State = { state: "loading" } | { state: "refused"; words: string } | { state: "failed"; error: unknown } | { state: "ready"; rows: StatusRow[] };

const counted = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);

function Row({ row, onOpen }: { row: StatusRow; onOpen: (slug: string) => void }) {
  const { icon: Icon, tone } = LOOKS[row.kind];
  const written = row.updatedAt ? new Date(row.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;
  const open = [counted(row.questions, "open Question", "open Questions"), counted(row.tasks, "open Task", "open Tasks"), counted(row.threads, "Thread with replies", "Threads with replies")].filter(Boolean);
  const body = (
    <>
      <span className="font-medium [overflow-wrap:anywhere]">{row.name}</span>
      <span className={cn("flex items-center gap-1.5 text-sm", tone)}><Icon aria-hidden className="size-4 shrink-0" />{row.words}</span>
      <span className="text-xs text-muted-foreground">{[row.period ? `Latest: ${row.period}` : null, written ? `updated ${written}` : null, row.nextDue ? `next Due Date ${row.nextDue}` : null].filter(Boolean).join(" · ")}</span>
      {open.length > 0 && <span className="flex items-center gap-1.5 text-xs"><ListChecks aria-hidden className="size-3.5 shrink-0" />{open.join(" · ")}</span>}
      {row.feedWarnings?.map((w) => <span key={w} className="text-xs text-destructive">{w}</span>)}
      {row.feedNotes?.map((w) => <span key={w} className="text-xs text-muted-foreground">{w}</span>)}
    </>
  );
  const box = "flex min-h-11 w-full flex-col gap-1 py-3 text-left";
  return (
    <li className="border-b border-border last:border-b-0">
      {row.slug ? <Button type="button" variant="ghost" className={cn(box, "h-auto items-start justify-start px-0 font-normal whitespace-normal")} onClick={() => onOpen(row.slug!)}>{body}</Button> : <div className={box}>{body}</div>}
    </li>
  );
}

// Read again each time the list is shown, so it is current after a value was recorded in a quick look.
function List({ dashboardId, onOpen }: { dashboardId: number; onOpen: (slug: string) => void }) {
  const [list, setList] = useState<State>({ state: "loading" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    dashboardStatusList(dashboardId).then((r) => live && setList(isActionError(r) ? { state: "refused", words: r.error } : { state: "ready", rows: r })).catch((error: unknown) => live && setList({ state: "failed", error }));
    return () => { live = false; };
  }, [dashboardId, tries]);
  return (
    <>
      <SheetHeader>
        <SheetTitle>Status</SheetTitle>
        <SheetDescription>The Metrics on this Dashboard, those needing attention first.</SheetDescription>
      </SheetHeader>
      <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <UpdateRequest of={{ dashboardId }} label="Get today's numbers" />
        {list.state === "loading" && <p className="text-sm text-muted-foreground" aria-live="polite">Loading…</p>}
        {list.state === "refused" && <p className="text-sm">{list.words}</p>}
        {list.state === "failed" && <LoadFailure error={list.error} words="The status did not load." onRetry={() => { setList({ state: "loading" }); setTries((n) => n + 1); }} />}
        {list.state === "ready" && (list.rows.length ? <ul>{list.rows.map((r, i) => <Row key={r.slug ?? `offered-${i}`} row={r} onOpen={onOpen} />)}</ul> : <p className="text-sm text-muted-foreground">No Metrics on this Dashboard yet.</p>)}
      </div>
    </>
  );
}

/** The "Status" button of a Dashboard's header, with its panel. */
export function DashboardStatusButton({ dashboardId }: { dashboardId: number }) {
  const [open, setOpen] = usePanel("status");
  const [slug, setSlug] = useState<string | null>(null);
  return (
    <>
      <Button type="button" variant="outline" className="max-md:h-11" onClick={() => { setSlug(null); setOpen(true); }}>
        <ListChecks aria-hidden /> Status
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          {slug ? <QuickLookPanel key={slug} slug={slug} back={{ label: "Back to the status list", onBack: () => setSlug(null) }} /> : <List dashboardId={dashboardId} onOpen={setSlug} />}
        </SheetContent>
      </Sheet>
    </>
  );
}
