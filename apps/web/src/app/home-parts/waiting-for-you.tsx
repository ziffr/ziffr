// Home's "Waiting for you" (GLOSSARY: Home, Schedule, Approval, Action): the person's own open items as rows, each with
// one button that opens the screen where it is done. It draws only what the core's `waitingForYou` returned; nothing here
// decides who may see what.
import Link from "next/link";
import { format, parseISO } from "date-fns";
import type { WaitingForYou, WaitingKind, WaitingRow } from "@ziffr/core/waiting-for-you";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ApproveRow, GiveAllButton } from "./row-actions";

const KIND: Record<WaitingKind, string> = { values: "Values", approval: "Approval", task: "Task", question: "Question", answered: "Answered" };
const days = (n: number) => `${n} working day${n === 1 ? "" : "s"} late`;

/** When a row is due, in a few words: "Due today", "Due 4 Dec", "Due 4 Nov, 11 working days late". */
function dueWords(r: Pick<WaitingRow, "kind" | "date" | "overdue" | "overdueWorkingDays">, today: string): string | null {
  if (r.kind === "answered") return null;
  if (!r.date) return "No due date";
  const day = format(parseISO(r.date), "d MMM");
  const lead = r.kind === "approval" ? `Asked ${day}` : r.date === today ? "Due today" : `Due ${day}`;
  return r.overdue && r.overdueWorkingDays > 0 ? `${lead}, ${days(r.overdueWorkingDays)}` : lead;
}

/** The row's one main button: two or more numbers due together open the combined form, an Approval is approved in place
 * once it says what it is, and every other row leads to the screen where it is done. */
function Action({ r }: { r: WaitingRow }) {
  const approval = r.kind === "approval" ? /^\/actions\/(\d{1,15})$/.exec(r.path) : null;
  if (r.kind === "values" && r.numbers.length > 1 && r.numbers.length === r.items) return <GiveAllButton numbers={r.numbers.map((n) => ({ slug: n.slug, period: n.period }))} label={r.button} primary={r.overdue} title={r.title} />;
  if (approval) return <ApproveRow actionId={Number(approval[1])} path={r.path} title={r.title} />;
  return (
    <Link href={r.path} className={cn(buttonVariants({ variant: r.overdue || r.kind !== "values" ? "default" : "outline" }), "max-sm:h-11 max-sm:w-full")}>
      {r.button}<span className="sr-only">: {r.title}</span>
    </Link>
  );
}

function Row({ r, today }: { r: WaitingRow; today: string }) {
  const due = dueWords(r, today);
  return (
    <li className="flex flex-col gap-3 border-b px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{KIND[r.kind]}</div>
        <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{r.title}</p>
        {r.numbers.length > 1 && (
          <p className="text-sm text-muted-foreground">
            {r.numbers.map((n, i) => <span key={n.path}>{i > 0 && ", "}<Link href={n.path} className="underline-offset-2 hover:underline">{n.name}</Link></span>)}
          </p>
        )}
        {(due || r.standingInFor) && (
          <p className={cn("text-sm", r.overdue ? "text-bad" : "text-muted-foreground")}>
            {due}{r.standingInFor && <span className="text-muted-foreground">{due && " · "}standing in for {r.standingInFor}</span>}
          </p>
        )}
      </div>
      <Action r={r} />
    </li>
  );
}

/** The section: a heading with the count of things, and the rows. Nothing is drawn when nothing waits. */
export function WaitingSection({ waiting }: { waiting: WaitingForYou }) {
  if (!waiting.rows.length) return null;
  return (
    <section aria-labelledby="waiting-heading" className="space-y-2">
      <h2 id="waiting-heading" className="text-base font-semibold">Waiting for you <span className="fig font-normal text-muted-foreground">{waiting.count}</span></h2>
      <Card className="gap-0 py-0"><ul>{waiting.rows.map((r, i) => <Row key={i} r={r} today={waiting.today} />)}</ul></Card>
    </section>
  );
}
