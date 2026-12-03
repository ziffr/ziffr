// "Asked by me" (GLOSSARY: Schedule, Action, Question, Task): the Questions and Tasks the person asked: answered ones
// waiting for them to close, open ones waiting for a reply, and Done, folded, grey and ticked, never red. The core
// decides what this person may read; this only draws it.
import Link from "next/link";
import { LinkPressed } from "@/components/link-pressed";
import { Check } from "lucide-react";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import type { Profile } from "@ziffr/core/types";
import type { AskedRow } from "@ziffr/core/actions-overview";
import { Person } from "@/components/avatar";
import { StatusBadge } from "@/components/status";
import { cn } from "@/lib/utils";

type People = Record<string, Profile | undefined>;

function Row({ a, people, quiet }: { a: AskedRow; people: People; quiet?: boolean }) {
  return (
    <li className="border-b border-border last:border-0">
      <Link href={`/actions/${a.id}`} className={cn("relative flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-[var(--muted)]", quiet && "text-muted-foreground")}>
        <StatusBadge status={a.status} kind={a.kind} />
        {a.kind === "task" && <span className="rounded-[var(--radius-control)] border border-[var(--border)] px-1.5 text-xs text-[var(--foreground)]">Task{a.dueDate ? `, due ${format(parseISO(a.dueDate), "d MMM")}` : ""}</span>}
        <span className="min-w-[14rem] flex-1">
          <span className="block text-xs text-muted-foreground">{a.metricName}, {a.periodLabel}</span>
          <span className={cn("block", !quiet && "font-medium")}>{a.isApproval ? approvalQuestionForWeb(a.question) : a.question}</span>
        </span>
        {a.value && (
          <span className="text-xs">
            <span className="fig">{a.value}</span>
            {a.changePercent !== null && <span className="ml-1 text-muted-foreground">{a.changePercent >= 0 ? "up" : "down"} {Math.abs(a.changePercent).toFixed(1)} %</span>}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-1 text-xs"><Person p={people[a.askerId]} /> asked <Person p={people[a.assigneeId]} /><span className="text-muted-foreground">, {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}</span></span>
        <LinkPressed />
      </Link>
    </li>
  );
}

const RECENT_DAYS = 30;

/** The rows as a card of lines, or a sentence when there are none. */
function Rows({ rows, people, quiet }: { rows: AskedRow[]; people: People; quiet?: boolean }) {
  if (!rows.length) return <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm text-muted-foreground">Nothing here.</p>;
  return <ul className="overflow-hidden stock rounded-[var(--radius-card)]">{rows.map((a) => <Row key={a.id} a={a} people={people} quiet={quiet} />)}</ul>;
}

/** What the person asked: Open (answered ones first, they wait to be closed), then Done. Done shows what was asked in
 * the last 30 days; older ones stay one fold away, so nothing becomes unreachable. */
export function AskedView({ rows, people, now = Date.now() }: { rows: AskedRow[]; people: People; now?: number }) {
  const open = [...rows.filter((r) => r.group === "answered"), ...rows.filter((r) => r.group === "open")];
  const done = rows.filter((r) => r.group === "done");
  const cutoff = now - RECENT_DAYS * 86_400_000;
  const recent = done.filter((r) => new Date(r.createdAt).getTime() >= cutoff);
  const older = done.filter((r) => new Date(r.createdAt).getTime() < cutoff);
  return (
    <div className="space-y-6">
      <section aria-label="Open">
        <h2 className="mb-2 text-sm font-semibold">Open <span className="font-normal text-muted-foreground">{open.length}</span></h2>
        <Rows rows={open} people={people} />
      </section>
      <section aria-label="Done">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Check aria-hidden className="size-4 text-muted-foreground" />Done, asked in the last {RECENT_DAYS} days <span className="font-normal text-muted-foreground">{recent.length}</span></h2>
        <Rows rows={recent} people={people} quiet />
        {older.length > 0 && (
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium underline sm:min-h-0">Older done <span className="ml-1 font-normal text-muted-foreground">{older.length}</span></summary>
            <div className="mt-2"><Rows rows={older} people={people} quiet /></div>
          </details>
        )}
      </section>
    </div>
  );
}
