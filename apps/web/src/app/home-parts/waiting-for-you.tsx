// "Waiting for you" (GLOSSARY: Home, Schedule, Approval, Action): the person's own open items as rows, on the Schedule
// all of them and on Home's wide screens the most urgent ones, each with
// one button that opens the screen where it is done. It draws only what the core's `waitingForYou` returned; nothing here
// decides who may see what.
import Link from "next/link";
import { format, parseISO } from "date-fns";
import type { WaitingForYou, WaitingKind, WaitingRow } from "@ziffr/core/waiting-for-you";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { HeldGroupActions } from "./held-group";
import { AnswerRow, ApproveRow, GiveAllButton } from "./row-actions";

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
function Action({ r, codes }: { r: WaitingRow; codes: Record<string, string> }) {
  if (r.held) return <HeldGroupActions held={r.held} title={r.title} />;
  const approval = r.kind === "approval" ? /^\/actions\/(\d{1,15})$/.exec(r.path) : null;
  if (r.kind === "values" && r.numbers.length > 1 && r.numbers.length === r.items) return <GiveAllButton numbers={r.numbers.map((n) => ({ slug: n.slug, period: n.period }))} label={r.button} primary={r.overdue} title={r.title} />;
  if (approval) return <ApproveRow actionId={Number(approval[1])} path={r.path} title={r.title} />;
  // One number the person has an own form link for: the same inline field as "Give both", no page change. The server
  // action behind it is the combined form's (the core's `giveAll`), which sends through that same link and its rules.
  const code = r.kind === "values" && r.numbers.length === 1 && r.items === 1 ? codes[r.numbers[0].slug] : undefined;
  if (code) return <GiveAllButton numbers={[{ slug: r.numbers[0].slug, period: r.numbers[0].period }]} label={r.button} primary={r.overdue} title={r.title} />;
  // A Task or Question is answered, closed or marked done in place; "Open" leads to the Action page, whose back link is Home.
  const action = r.kind === "task" || r.kind === "question" || r.kind === "answered" ? /^\/actions\/(\d{1,15})$/.exec(r.path) : null;
  if (action && (r.kind === "task" || r.kind === "question" || r.kind === "answered")) return <AnswerRow actionId={Number(action[1])} path={r.path} title={r.title} kind={r.kind} />;
  const href = r.path;
  return (
    <Link href={href} className={cn(buttonVariants({ variant: r.overdue || r.kind !== "values" ? "default" : "outline" }), "max-sm:h-11 max-sm:w-full")}>
      {r.button}<span className="sr-only">: {r.title}</span>
    </Link>
  );
}

function Row({ r, today, codes }: { r: WaitingRow; today: string; codes: Record<string, string> }) {
  const due = dueWords(r, today);
  return (
    <li className="flex flex-col gap-3 border-b px-4 py-3 last:border-0 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{KIND[r.kind]}</div>
        <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{r.title}</p>
        {r.numbers.length > 1 && (
          <p className="text-sm text-muted-foreground max-sm:flex max-sm:flex-wrap max-sm:gap-x-3">
            {/* Each name is a 44 px tap target on a phone: a block with a 44 px line, so the height does not depend on the font. */}
            {r.numbers.map((n, i) => <span key={n.path} className="max-sm:block"><span className="max-sm:hidden">{i > 0 && ", "}</span><Link href={n.path} className="underline-offset-2 hover:underline max-sm:block max-sm:min-h-11 max-sm:leading-[2.75rem]">{n.name}</Link></span>)}
          </p>
        )}
        {(due || r.standingInFor) && (
          <p className={cn("text-sm", r.overdue ? "text-bad" : "text-muted-foreground")}>
            {due}{r.standingInFor && <span className="text-muted-foreground">{due && " · "}standing in for {r.standingInFor}</span>}
          </p>
        )}
      </div>
      <Action r={r} codes={codes} />
    </li>
  );
}

/** The section: a heading with the count of things, and the rows. With `most`, only the first rows (late ones come first)
 * and a link to the rest in the Schedule. Nothing is drawn when nothing waits. */
export function WaitingSection({ waiting, codes, most, className }: { waiting: WaitingForYou; codes: Record<string, string>; most?: number; className?: string }) {
  if (!waiting.rows.length) return null;
  const rows = most ? waiting.rows.slice(0, most) : waiting.rows;
  return (
    <section aria-labelledby="waiting-heading" className={cn("space-y-2", className)}>
      <h2 id="waiting-heading" className="text-base font-semibold">Waiting for you <span className="fig font-normal text-muted-foreground">{waiting.count}</span></h2>
      <Card className="gap-0 py-0">
        <ul>{rows.map((r) => <Row key={`${r.kind}|${r.path}|${r.numbers.map((n) => `${n.slug}@${n.period}`).join(",")}|${r.title}`} r={r} today={waiting.today} codes={codes} />)}</ul>
        {most && <Link href="/schedule" className="flex min-h-11 items-center justify-center border-t text-sm font-medium underline underline-offset-4">All in Schedule</Link>}
      </Card>
    </section>
  );
}
