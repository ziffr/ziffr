// The last screen after values from a spreadsheet file were recorded (spec 0147; GLOSSARY: Spreadsheet Source): what was
// saved and what to do next time.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { Place } from "@ziffr/core/spreadsheet-source";
import type { SpreadsheetRecordResult } from "@ziffr/core/spreadsheet-sources";
import { Button, buttonVariants } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { reminderNextAction, setReminderAction } from "./reminder-actions";
import { firstReminder, reminderWords } from "./reminder-words";
import { CARD, periodText, periodWord, type ScreenMetric } from "./shared";
import type { DraftMetric } from "./spreadsheet-screen";

/** The newest value that was read, and the span of periods it ends. */
export type LastSent = { value: number; first: string; to: string; shape: Place["shape"] };

/** "Saved", the values by period, and how the next number should arrive. `one` is set when the screen was for one Metric. */
export function DoneScreen({ sent, last, one, metrics, numberStyle, draft, usedPage, sourceId, partly }: {
  sent: { recorded: number; results: SpreadsheetRecordResult[] }; last: LastSent | null; one: ScreenMetric | null; metrics: ScreenMetric[];
  numberStyle: NumberStyle; draft?: DraftMetric; usedPage?: string; sourceId: number | null;
  /** Set where New metric could not save everything chosen for the Metric. */
  partly?: boolean;
}) {
  const length = one?.period ?? "month";
  const span = !last ? "" : last.first === last.to ? periodText(last.to, length) : `${periodText(last.first, length)} to ${periodText(last.to, length)}`;
  const metricOf = (id: number) => metrics.find((m) => m.id === id);
  // One choice for every Metric just saved. Read after the screen shows: when it cannot be read, the screen offers the plain buttons.
  const saved = [...new Set(sent.results.map((r) => r.metricId).filter((id) => id > 0))].join();
  const [next, setNext] = useState<ReturnType<typeof firstReminder> | null>(null);
  const [choice, setChoice] = useState<"remind" | "fetch" | "neither">("remind");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!saved || sourceId === null) return;
    let live = true;
    void reminderNextAction(saved.split(",").map(Number)).then((a) => { try { const all = unwrap(a); const first = firstReminder(all); if (live) setNext(first ? { ...first, on: all.some((r) => r.on) } : null); } catch { /* the plain buttons stay */ } });
    return () => { live = false; };
  }, [saved, sourceId]);
  const done = async () => {
    setBusy(true);
    setFailed(null);
    try {
      if (next && (choice === "remind" || next.on)) unwrap(await setReminderAction(saved.split(",").map(Number), choice === "remind"));
      window.location.assign(choice === "fetch" ? `/sources/spreadsheet/${sourceId}` : (draft?.next ?? (one && usedPage ? `/metrics/${usedPage}` : "/metrics")));
    } catch (e) {
      setFailed(shown(e));
      setBusy(false);
    }
  };
  const choices = next ? [
    { id: "remind" as const, title: "Remind me to upload the file", note: reminderWords(next) },
    { id: "fetch" as const, title: "Fetch it by itself", note: "Paste the link to the file or its folder, then download the n8n workflow" },
    { id: "neither" as const, title: "Neither", note: null },
  ] : [];
  return (
    <div className={cn(CARD, "items-start py-6")} data-testid="spreadsheet-sent" data-recorded={sent.recorded} role="status">
      <span className="flex size-12 items-center justify-center rounded-full bg-sheet text-sheet-ink"><Check aria-hidden /></span>
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{next ? `Saved. How should ${periodText(next.period, next.length)}’s ${saved.includes(",") ? "numbers" : "number"} arrive?` : one ? `Saved. ${one.name} is in your metrics.` : "Saved."}</h2>
      <p>{sent.recorded === 1 ? "1 value" : `${sent.recorded} values`} recorded{one && span ? `: ${span}` : ""}.{last && one ? <> Latest: <strong>{formatValue(one, last.value, numberStyle)}</strong>.</> : null}</p>
      {!next && <p className="text-sm"><strong>Next {one ? periodWord(one.period) : "time"}:</strong> {one ? `open ${one.name} and drop the new file. Ziffr finds the ${last?.shape === "single" ? "cell" : last?.shape === "down" ? "column" : "row"} again by itself.` : "choose the new file here and Ziffr finds the numbers again."}</p>}
      {partly && <p className="text-sm text-destructive">Not everything chosen could be saved, such as some of the people you named. Look over the settings on its page.</p>}
      <ul className="flex flex-col gap-1 text-sm">
        {sent.results.filter((r) => !r.ok || r.outcome !== "recorded").map((r) => (
          <li key={`${r.metricId}|${r.period}`} className="[overflow-wrap:anywhere]">{metricOf(r.metricId)?.name ?? "A number"}, {periodText(r.period, metricOf(r.metricId)?.period ?? "month")}: {r.detail}</li>
        ))}
      </ul>
      {next ? (
        <>
          <RadioGroup aria-label="How the next number should arrive" value={choice} onValueChange={(v) => setChoice(v as typeof choice)} className="gap-2">
            {choices.map((c) => (
              <label key={c.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-card)] border border-border p-3 has-[[data-checked]]:border-primary">
                <RadioGroupItem value={c.id} className="mt-1 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-medium">{c.title}</span>{c.note && <span className="block text-sm text-muted-foreground">{c.note}</span>}</span>
              </label>
            ))}
          </RadioGroup>
          {failed && <p role="alert" className="text-sm text-destructive">{failed}</p>}
          <Button type="button" className="h-11 max-sm:w-full" disabled={busy} onClick={done}>Done</Button>
        </>
      ) : <div className="flex flex-wrap gap-2">
        {draft?.next ? <Button type="button" className="h-11" onClick={() => window.location.assign(draft.next!)}>Go on</Button> : <>
        {one && usedPage && <Link href={`/metrics/${usedPage}`} className={cn(buttonVariants(), "h-11")}>Open {one.name}</Link>}
        {one ? <Link href="/metrics" className={cn(buttonVariants({ variant: "outline" }), "h-11")}>All metrics</Link> : sourceId !== null && <Link href={`/sources/spreadsheet/${sourceId}`} className="inline-flex min-h-11 items-center underline">See this spreadsheet</Link>}
        </>}
      </div>}
    </div>
  );
}
