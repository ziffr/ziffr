"use client";
// Ticking Metrics in the Metrics list to download their values (spec 0056), to delete them (spec 0065) or to say when
// they ask for a note (spec 0064; GLOSSARY: Metric), or to read them in a spreadsheet (spec 0092; GLOSSARY: Spreadsheet Link). The checkboxes belong to the bar's form through their `form` attribute, so the page stays a server page and
// the download is a plain GET to /metric-values, which the core checks. Only slugs and ids are sent; the server decides
// what is in the file and what may be deleted.
import { ChevronDown, Download, MessageSquarePlus, Sheet, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AskNoteMetrics } from "@/components/ask-note-metrics";
import { openMetricChange } from "@/components/metric-changes";
import { cn } from "@/lib/utils";
import { DeleteMetrics } from "@/components/delete-metrics";
import { SpreadsheetLinkDialog } from "@/components/spreadsheet-link-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { ASK_NOTE_MANY } from "@ziffr/core/ask-note";

const CHANGE_LABELS = { tags: "Tags…", owner: "Owner…", submitters: "Submitters…", access: "Access…", numbers: "Unit and format…", targets: "Target…", allowed: "Allowed range…", lists: "Hide or show…", retention: "Retention…", workflow: "Workflow…", period: "Period…", collecting: "Collecting…", archive: "Archive…", restore: "Restore…" };

/** The id the checkboxes name in their `form` attribute. */
const FORM = "metrics-export";
/** The id of the line that says how to make Change… work. */
const HINT = "metrics-change-hint";
/** In a `top` bar with little room an action shows its icon only; its words stay its name. */
const NARROW = (top: boolean) => (top ? "md:@max-[52rem]:sr-only" : undefined);

const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>(`input[name="metric"][form="${FORM}"]`));

/** Ticks or unticks every Metric the list shows, then says so once, as a person's own tick does. */
function tickAll(on: boolean) {
  const all = boxes();
  all.forEach((b) => { b.checked = on; });
  all[0]?.dispatchEvent(new Event("change", { bubbles: true }));
}

/** What is ticked now: how many, out of how many shown, their ids, and the names of the ticked Derived Metrics.
 * Counted again when a box changes and when `list` does, that is when a filter changes which rows are shown. */
function useTicks(list: string) {
  const [ticks, setTicks] = useState<{ picked: number; shown: number; ids: number[]; derived: string[] }>({ picked: 0, shown: 0, ids: [], derived: [] });
  useEffect(() => {
    const count = () => {
      const all = boxes();
      const ticked = all.filter((b) => b.checked);
      setTicks({ picked: ticked.length, shown: all.length, ids: ticked.map((b) => Number(b.dataset.id)), derived: ticked.flatMap((b) => b.dataset.derived ?? []) });
    };
    count();
    // Ticks are made in the list, outside these components: listen where they bubble to.
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [list]);
  return ticks;
}

/** One row's checkbox, 44 px to press. `derived` marks a Derived Metric, which the bar says has no values of its own. */
export function MetricTick({ id, slug, name, derived }: { id: number; slug: string; name: string; derived: boolean }) {
  return (
    <label className="flex size-11 cursor-pointer items-center justify-center">
      <NativeCheckbox name="metric" value={slug} form={FORM} data-id={id} data-derived={derived ? name : undefined} aria-label={`Select ${name}`} />
    </label>
  );
}

/** The box in the table head that ticks every Metric the list shows; half ticked while only some are. */
export function SelectAllMetrics({ list }: { list: string }) {
  const { picked, shown } = useTicks(list);
  return (
    <label className="flex size-11 cursor-pointer items-center justify-center">
      <NativeCheckbox aria-label="Select all" checked={shown > 0 && picked === shown} ref={(el) => { if (el) el.indeterminate = picked > 0 && picked < shown; }} onChange={(e) => tickAll(e.target.checked)} />
    </label>
  );
}

/** What the bar says: how many are selected, whether that is too many for one file, and which add no values. */
function words(picked: number, derived: string[], max: number) {
  if (picked === 0) return { count: "", note: "" };
  const count = `${picked} selected`;
  const tooMany = picked > max ? `One download, change or deletion holds at most ${max} Metrics: untick some and do it in parts.` : "";
  if (!derived.length) return { count, note: tooMany };
  const own = derived.length === 1 ? `${derived[0]} is worked out from other Metrics and has no values of its own.` : `${derived.length} of them are worked out from other Metrics and have no values of their own.`;
  return { count, note: [tooMany, own].filter(Boolean).join(" ") };
}

/** The bar of the Metrics list: how many are ticked, "Ask for a note…" and "Delete…" (for who may create, so never a
 * Guest), "Download values" and "Clear"; `max` is the most one download or deletion holds. **Use in a spreadsheet** is
 * there when `spreadsheetMax` says a Spreadsheet Link may be made, and takes at most that many.
 * **Change…** (spec 0138) is there when `change` says who is looking may change many Metrics, at most `change.max` of
 * them; under Archived it offers only Restore.
 * With `top` the bar stands above the list from 768 px and stays at the top while it scrolls: with nothing ticked it
 * holds `create` and a disabled Change…. Without `top`, and always on a phone, it appears at the foot of the screen
 * when something is ticked. Its form and its status line are always there, only out of sight, so a screen reader hears
 * the count when the first Metric is ticked. Put it straight into the column that holds the list, or it cannot stick. */
export function MetricExportBar({ max, list, canDelete, spreadsheetMax, change = null, top = false, create = null }: { max: number; list: string; canDelete: boolean; spreadsheetMax: number | null; change?: { max: number; archived: boolean } | null; top?: boolean; create?: React.ReactNode }) {
  const { picked, shown, ids, derived } = useTicks(list);
  // The Metrics the dialog is about: taken when it opens, so the list changing under it does not change them.
  const [deleting, setDeleting] = useState<number[] | null>(null);
  const [asking, setAsking] = useState<number[] | null>(null);
  const [linking, setLinking] = useState<number[] | null>(null);
  const { count, note } = words(picked, derived, max);
  const overSheet = spreadsheetMax !== null && picked > spreadsheetMax ? `A spreadsheet address takes at most ${spreadsheetMax} Metrics.` : "";
  return (
    <>
    <form id={FORM} method="get" action="/metric-values" className={cn(
      // The phone's card, the same with and without `top`.
      picked === 0 ? (top ? "max-md:sr-only" : "sr-only") : "stock z-30 rounded-[var(--radius-card)] text-sm shadow-lg max-md:fixed max-md:inset-x-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom)+0.5rem)] max-md:grid max-md:grid-cols-2 max-md:items-center max-md:gap-2 max-md:p-3",
      // From 768 px: one row of a fixed least height, so ticking does not move the list; or, without `top`, a card at the foot.
      top && "@container md:stock md:sticky md:top-0 md:z-30 md:flex md:min-h-15 md:items-center md:gap-x-2 md:rounded-[var(--radius-card)] md:px-3 md:py-2 md:text-sm md:shadow-sm",
      !top && picked > 0 && "md:sticky md:bottom-3 md:mt-3 md:flex md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1 md:p-3",
    )}>
      {change && (picked > 0 || top) && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" className={cn("min-h-11 max-md:order-3 sm:min-h-9", picked === 0 && "max-md:hidden")} variant={picked === 0 ? "outline" : "default"} disabled={picked === 0 || picked > change.max} aria-describedby={picked === 0 ? HINT : undefined} />}>
            Change… <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent side={top ? "bottom" : "top"} align="start" className="w-60 max-w-[calc(100vw-1rem)]">
            {(change.archived ? (["restore"] as const) : (["tags", "owner", "submitters", "access", "workflow", "period", "collecting", "numbers", "targets", "allowed", "lists", "retention", "archive"] as const)).map((k) => (
              <DropdownMenuItem key={k} className="min-h-11 sm:min-h-8" onClick={() => openMetricChange(k, ids)}>
                {CHANGE_LABELS[k]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {change && top && picked === 0 && <span id={HINT} className="min-w-0 text-xs text-muted-foreground max-md:hidden">Tick Metrics to change them</span>}
      <span role="status" className={cn("min-w-0 max-md:order-1", top && picked > 0 && "md:whitespace-nowrap")}>
        <span className="font-medium">{count}</span>
        {(note || overSheet) && (
          // Under a `top` bar the notes hang below it, over the list, so the list stays where it is.
          <span className={cn("block text-muted-foreground", top && "md:stock md:absolute md:inset-x-0 md:top-full md:mt-1 md:whitespace-normal md:rounded-[var(--radius-control)] md:px-3 md:py-1.5 md:shadow-md")}>
            {[note, overSheet].filter(Boolean).join(" ")}
          </span>
        )}
      </span>
      {top && picked === 0 && create && <div className="ml-auto max-md:hidden">{create}</div>}
      {/* On a phone the bar is a card fixed above the tab bar: the count and Clear on one row, then equal 44 px actions in two
            columns (Download values on a row of its own, as the main action); the group is `contents` there, so they are the card's grid cells. */}
      <span className={cn("flex items-center justify-end max-md:contents", top ? "md:gap-x-2" : "flex-wrap gap-x-3", picked === 0 && top && create ? "md:hidden" : "ml-auto")}>
        {/* Nothing out of sight can be reached by keyboard: these two exist only while the bar shows, and the button
            below is disabled until then. On a phone the table head, and its "Select all" box, are not shown. */}
        <span className="max-md:order-2 max-md:flex max-md:justify-end md:contents">
          {picked > 0 && picked < shown && <Button type="button" variant="ghost" className="min-h-11 sm:hidden" onClick={() => tickAll(true)}>Select all</Button>}
          {picked > 0 && <Button type="button" variant="ghost" className="min-h-11 min-w-11 sm:min-h-9" onClick={() => { tickAll(false); boxes()[0]?.focus(); }}>Clear</Button>}
        </span>
        {picked > 0 && canDelete && (
          <Button type="button" variant="outline" className="min-h-11 max-md:order-4 sm:min-h-9" disabled={picked > ASK_NOTE_MANY} title="Ask for a note…" onClick={() => setAsking(ids)}>
            <MessageSquarePlus aria-hidden /> <span className={NARROW(top)}>Ask for a note…</span>
          </Button>
        )}
        {picked > 0 && canDelete && (
          <Button type="button" variant="outline" className="min-h-11 max-md:order-5 sm:min-h-9" disabled={picked > max} title="Delete…" onClick={() => setDeleting(ids)}>
            <Trash2 aria-hidden /> <span className={NARROW(top)}>Delete…</span>
          </Button>
        )}
        {picked > 0 && spreadsheetMax !== null && (
          <Button type="button" variant="outline" className="min-h-11 max-md:order-6 max-md:col-span-2 sm:min-h-9" disabled={picked > spreadsheetMax} title="Use in a spreadsheet" onClick={() => setLinking(ids)}>
            <Sheet aria-hidden /> <span className={NARROW(top)}>Use in a spreadsheet</span>
          </Button>
        )}
        {/* Always the form's button, also while disabled: Enter on a checkbox never sends an empty or too long list. */}
        <Button type="submit" variant={change && picked > 0 ? "outline" : "default"} className={cn("min-h-11 max-md:order-3 sm:min-h-9", change && picked > 0 ? "max-[359px]:col-span-2" : "max-md:col-span-2", top && picked === 0 && "md:hidden")} disabled={picked === 0 || picked > max}>
          <Download aria-hidden /> Download values
        </Button>
      </span>
    </form>
    {/* The phone's bar is fixed over the page: room under the last card, so it does not cover it. */}
    {picked > 0 && <div aria-hidden className={cn("order-last md:hidden", spreadsheetMax === null ? "h-52" : "h-64")} />}
    {/* Outside the form: its fields and its Enter are not the download's. */}
    <SpreadsheetLinkDialog ids={linking} onClose={() => setLinking(null)} />
    <AskNoteMetrics ids={asking} onClose={() => setAsking(null)} />
    <DeleteMetrics ids={deleting ?? []} open={deleting !== null} onOpenChange={(o) => { if (!o) setDeleting(null); }} onDeleted={() => tickAll(false)} />
    </>
  );
}
