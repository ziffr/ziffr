"use client";
// GLOSSARY: Schedule, Workflow. What the Schedule shows when nothing is scheduled but the person has Metrics without a
// Workflow: one row each, with the button that puts it on a rhythm. A fed Metric is never asked for, so its row leads
// to where its values come from. It draws only what the core listed for this person.
import { useState, useTransition } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import type { FirstRequest, RhythmChoices, RhythmRow } from "@ziffr/core/schedule-rhythm";
import { Button, buttonVariants } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { askOnRhythm } from "./actions";
import { setReminderAction } from "@/app/sources/spreadsheet/reminder-actions";
import { reminderWords } from "@/app/sources/spreadsheet/reminder-words";

type Period = RhythmRow["period"];
const ADVERB: Record<Period, string> = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };

const when = (f: FirstRequest) => `${format(parseISO(f.day!), "EEEE d MMMM")}, ${f.hour}:00`;
/** "Monday 4 January, 8:00, by email", or why nothing would arrive. */
const requestWords = (f: FirstRequest) => (f.problem ? `${when(f)}. Nothing reaches the person yet: ${f.problem}` : `${when(f)}, ${f.way}.`);

const joined = (sends: string[]) => (sends.length > 1 ? `${sends[0] === "you" ? "You" : sends[0]} and others send it` : !sends.length || sends[0] === "you" ? "you send it" : `${sends[0]} sends it`);

function line(r: RhythmRow) {
  if (r.fed) return r.fed.kind === "feed" ? `Comes from ${r.fed.name} · nobody is asked` : `Comes from ${r.fed.kind === "spreadsheet" ? "your spreadsheet" : "a system"} · nobody is asked`;
  return `${ADVERB[r.period]} · ${joined(r.sends)}`;
}

const buttonWords = (r: RhythmRow) => {
  const who = r.sends.length > 1 ? "them" : !r.sends.length || r.sends[0] === "you" ? "me" : r.sends[0];
  return `Ask ${who} every ${r.period}`;
};

const change = (workflowId: number | null) => (
  <Link href={workflowId ? `/workflows/${workflowId}` : "/workflows"} className="inline-flex min-h-11 items-center underline underline-offset-[3px]">Change day and time</Link>
);

/** The card: a headline, one row per Metric, and when the next request would go. */
export function RhythmCard({ choices, others }: { choices: RhythmChoices; others: string | null }) {
  // What the buttons answered, by Metric. The rows stay as they were loaded, each saying what happened to it.
  const [done, setDone] = useState<Record<number, FirstRequest & { workflowId: number }>>({});
  const [failed, setFailed] = useState<Record<number, string>>({});
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<number | null>(null);
  const { rows, total, next } = choices;
  const firstAskable = rows.find((r) => !r.fed && !done[r.id]);
  const [reminded, setReminded] = useState<Record<number, string>>({});
  const remind = (id: number) => {
    setBusy(id);
    setFailed(({ [id]: _, ...rest }) => rest);
    start(async () => {
      try {
        const [next] = unwrap(await setReminderAction([id], true));
        setReminded((d) => ({ ...d, [id]: `Done. ${reminderWords(next!)}.` }));
      } catch (e) {
        setFailed((f) => ({ ...f, [id]: shown(e) }));
      }
    });
  };
  const ask = (id: number) => {
    setBusy(id);
    setFailed(({ [id]: _, ...rest }) => rest);
    start(async () => {
      try {
        const answer = unwrap(await askOnRhythm(id));
        setDone((d) => ({ ...d, [id]: answer }));
      } catch (e) {
        setFailed((f) => ({ ...f, [id]: shown(e) }));
      }
    });
  };
  const count = rows.length === total ? (total === 1 ? "You have 1 metric, but it is not on a rhythm yet." : `You have ${total} metrics, but none is on a rhythm yet.`) : rows.length === 1 ? "1 of your metrics is not on a rhythm yet." : `${rows.length} of your metrics are not on a rhythm yet.`;
  return (
    <div className="stock rounded-[14px] p-6 max-sm:p-4">
      <h2 className="text-[22px] font-bold leading-snug tracking-tight">{count}</h2>
      <p className="mt-2 mb-3 text-muted-foreground">Pick how often Ziffr should ask. Then the dates appear here.</p>
      <ul>
        {rows.map((r) => {
          const answer = done[r.id];
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border)] py-3">
              <div className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
                <p className="font-semibold">{r.name}</p>
                <p className="text-sm text-muted-foreground">{line(r)}</p>
              </div>
              {r.fed?.kind === "spreadsheet" && r.fed.mine && r.fed.own && (reminded[r.id] || r.fed.reminds
                ? <p role="status" className="w-full text-sm">{reminded[r.id] ?? "Ziffr reminds you to upload the file."}</p>
                : <Button type="button" variant="outline" disabled={pending} onClick={() => remind(r.id)} className="min-h-12 px-4 max-sm:w-full">Remind me to upload</Button>)}
              {!answer && (r.fed ? (
                <Link href={r.fed.kind === "spreadsheet" && r.fed.mine ? `/metrics/${r.slug}/upload` : `/metrics/${r.slug}`} className={buttonVariants({ variant: "outline", className: "min-h-12 px-4 max-sm:w-full" })}>
                  {r.fed.kind === "spreadsheet" && r.fed.mine ? "Upload a new file" : "See where it comes from"}
                </Link>
              ) : (
                <Button type="button" variant={r === firstAskable ? "default" : "outline"} disabled={pending} onClick={() => ask(r.id)} className="min-h-12 px-4 max-sm:w-full">
                  {pending && busy === r.id ? "Setting it up…" : buttonWords(r)}
                </Button>
              ))}
              {answer && (
                <p role="status" className="w-full text-sm">
                  Done, Ziffr asks every {r.period}. {answer.day ? `The first request goes ${requestWords(answer)}` : "Its Workflow has no day to ask yet."} {change(answer.workflowId)}
                </p>
              )}
              <p role="alert" className="w-full text-sm text-destructive empty:hidden">{failed[r.id]}</p>
            </li>
          );
        })}
      </ul>
      {next?.day && !Object.keys(done).length && (
        <p className="border-t border-[var(--border)] pt-2 text-sm text-muted-foreground">
          Next would be: <strong className="font-semibold text-foreground">{next.name}</strong>, {requestWords(next)} {change(next.workflowId)}
        </p>
      )}
      {others && <p className="text-sm"><Link href={others} className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-[3px]">Include what others have scheduled</Link></p>}
    </div>
  );
}
