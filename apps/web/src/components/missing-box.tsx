// "What was missing" (spec 0139; GLOSSARY: Closing Snapshot, Interim Snapshot): what a Snapshot was taken without, fixed at
// that moment, and below it what arrived since. The core gives each reader only the lines they may see (readMissing);
// this file draws them and decides nothing.
import { formatDate, formatValue } from "@ziffr/core/format";
import type { MissingLine, MissingShown } from "@ziffr/core/missing-rules";
import { periodLabel } from "@ziffr/core/periods";
import type { CanvasData } from "@ziffr/core/types";
import { cn } from "@/lib/utils";

type Kept = Pick<CanvasData, "metrics" | "numberStyle" | "yearStart">;

/** What a line is about: the Metric and its periods, the task or the question. `data` names the periods; without it the page has. */
function About({ line, data }: { line: MissingLine; data?: Kept }) {
  if (line.kind === "task") return <span className="font-medium">Task: {line.text}</span>;
  if (line.kind === "question") return <span className="font-medium">Question open: &ldquo;{line.text}&rdquo;</span>;
  const m = data?.metrics.find((x) => x.id === line.metricId);
  const some = m ? line.periods.slice(0, 4).map((p) => periodLabel(p, m.period, data!.yearStart)) : [];
  const more = line.periods.length - some.length;
  return <><span className="font-medium">{line.name}</span>{some.length > 0 && `, ${some.join(", ")}${more > 0 ? ` and ${more} more` : ""}`}</>;
}

/** Who a line waits (or waited) for, in a few words. */
function whoOf(line: MissingLine, now: boolean): string {
  if (line.kind === "question") return line.from && line.to ? `${line.from} to ${line.to}` : line.from ?? line.to ?? "";
  if (line.kind === "task") return [line.person, now ? "" : "not done"].filter(Boolean).join(", ");
  if (line.waits) return now ? "in, but not locked yet" : "in, but not approved yet";
  return now ? line.people.join(", ") : `no value${line.people.length ? ` from ${line.people.join(", ")}` : ""}`;
}

/** The lines of what is missing, one below the other. `now`: they are still waited for (the Workflow page), so a late one says so. */
export function MissingLines({ lines, data, now = false }: { lines: MissingLine[]; data?: Kept; now?: boolean }) {
  return (
    <ul className="space-y-1">
      {lines.map((l, i) => {
        const who = whoOf(l, now);
        const late = now && l.kind !== "question" && l.late > 0 ? `${l.late} day${l.late === 1 ? "" : "s"} late` : "";
        return <li key={i} className="[overflow-wrap:anywhere]"><About line={l} data={data} />{[who, late].filter(Boolean).map((t) => ` · ${t}`).join("")}</li>;
      })}
    </ul>
  );
}

/** What came after the Snapshot was taken, of one line; none when nothing did. */
function sinceOf(l: MissingLine, data: Kept): string[] {
  const on = (d: string | null) => (d ? ` on ${formatDate(d)}` : "");
  if (l.kind === "task") return l.since ? [`Task “${l.text}” done${on(l.since.on)}`] : [];
  if (l.kind === "question") return l.since ? [`Question “${l.text}” answered or closed${on(l.since.on)}`] : [];
  const m = data.metrics.find((x) => x.id === l.metricId);
  return m ? l.since.map((s) => `${l.name}, ${periodLabel(s.start, m.period, data.yearStart)}, arrived${on(s.on)}: ${formatValue(m, s.value, data.numberStyle)}`) : [];
}

/** The box on a Snapshot and its slides; nothing when nothing was missing that this reader may see. */
export function MissingBox({ missing, data, className }: { missing: MissingShown | null; data: Kept; className?: string }) {
  if (!missing || !missing.lines.length) return null;
  const since = missing.lines.flatMap((l) => sinceOf(l, data));
  return (
    <section aria-label="What was missing" className={cn("rounded-[var(--radius-card)] border border-[var(--border)] bg-card px-4 py-3 text-sm text-[var(--foreground)]", className)}>
      <h2 className="mb-2 text-sm font-semibold">What was missing on {formatDate(missing.at)}</h2>
      <MissingLines lines={missing.lines} data={data} />
      {since.length > 0 && (
        <div className="mt-3 border-t border-[var(--border)] pt-2 text-muted-foreground">
          <p className="font-medium">Arrived since:</p>
          <ul className="mt-1 space-y-0.5">{since.map((t, i) => <li key={i} className="[overflow-wrap:anywhere]">{t}</li>)}</ul>
          <p className="mt-1">The Snapshot is unchanged.</p>
        </div>
      )}
    </section>
  );
}
