"use client";
// The Timeline in a Metric's quick look (GLOSSARY: Quick look, Question, Task, Value Note): what is still open first, then
// the periods newest first with what was asked, done and noted about each. Read when the panel opens, a few periods at a
// time; what a person sees and may do in it is decided by the core (quickLookTimeline), which checks every write again.
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ListTodo, MessageCircleQuestion, NotebookPen, Plus } from "lucide-react";
import { toast } from "sonner";
import { assignInPlace } from "@/app/canvas-actions";
import { quickLookTimeline } from "@/app/quick-look-actions";
import { writeNote } from "@/app/value-note-actions";
import { ActionThreadRow } from "@/components/action-thread-row";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LoadFailure } from "@/components/load-failure";
import { ValueNoteText } from "@/components/value-note";
import { ValueNoteField } from "@/components/value-note-field";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { writePanel } from "@/lib/panel-param";
import { periodRecordUrl } from "@/lib/period-record-url";
import { ratingValueWords } from "@/lib/rating-words";
import { formatDate, formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { QuickLookMetric } from "@ziffr/core/quick-look";
import type { QuickLookTimeline as Timeline, TimelineAction, TimelineEntry } from "@ziffr/core/quick-look-timeline";

const FILTERS = [["all", "All"], ["question", "Questions"], ["task", "Tasks"], ["note", "Notes"]] as const;
type Filter = (typeof FILTERS)[number][0];
type Adding = "note" | "question" | "task";

/** The height of a control: 44 px on a phone and under a finger, compact beside a mouse. */
const TAP = "h-11 md:h-8 pointer-coarse:h-11";

const shows = (filter: Filter, e: TimelineEntry) => filter === "all" || filter === (e.type === "action" ? e.kind : "note");

/** The Timeline of the Metric the panel is about, with its filter, "Add" and "Show earlier". */
export function QuickLookTimeline({ metric, numberStyle }: { metric: QuickLookMetric; numberStyle: NumberStyle }) {
  const [pages, setPages] = useState<Timeline[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // What a read that did not come back threw; a refusal in words has none.
  const [thrown, setThrown] = useState<unknown>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState<Adding | null>(null);
  const [reading, start] = useTransition();
  // Only the newest read is shown: a slow one that comes back after a change here must not put the old list back.
  const turn = useRef(0);
  // How many pages were asked for: a change made while "Show earlier" still reads must not lose that page.
  const wanted = useRef(1);

  /** Reads every page asked for afresh, so a change keeps the earlier periods that were opened. */
  const read = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const got: Timeline[] = [];
      let before: string | null = null;
      do {
        const page: Awaited<ReturnType<typeof quickLookTimeline>> = await quickLookTimeline(metric.slug, before);
        if (mine !== turn.current) return;
        if (isActionError(page)) { setFailed(page.error); setThrown(null); return; }
        got.push(page);
        before = page.earlier;
      } while (before && got.length < wanted.current);
      setPages(got);
      setFailed(null);
    } catch (error) {
      if (mine === turn.current) { setFailed("The timeline did not load."); setThrown(error); }
    }
  }, [metric.slug]);
  useEffect(() => { void read(); }, [read]);

  const refresh = () => void read();
  const heading = <h3 className="text-sm font-semibold">Timeline</h3>;
  if (!pages) return <section aria-label="Timeline" className="space-y-2 border-t border-border pt-4">{heading}{failed ? <LoadFailure error={thrown} words={failed} onRetry={() => start(read)} /> : <p className="text-sm text-muted-foreground" aria-live="polite">Loading…</p>}</section>;

  const { metricId, people, open: allOpen } = pages[0]!;
  const periods = pages.flatMap((p) => p.periods);
  const earlier = pages.at(-1)!.earlier;
  const open = allOpen.filter((a) => shows(filter, a));
  const shown = periods.map((p) => ({ ...p, entries: p.entries.filter((e) => shows(filter, e)) })).filter((p) => filter === "all" || p.entries.length > 0);
  const said = (v: number) => ratingValueWords(metric, v) ?? formatValue(metric, v, numberStyle);
  const choices = (of: typeof periods) => of.flatMap((p) => (p.value === null ? [] : [{ period: p.period, label: p.label, value: said(p.value) }]));
  const valued = choices(periods);
  const unvalued = pages[0]?.unvalued;
  const askAbout = !people.length ? [] : valued.length || !unvalued ? valued : [{ ...unvalued, value: "no value yet" }];
  const noteOn = choices(periods.filter((p) => p.mayWriteNote));
  const offers = [
    ...(noteOn.length ? [["note", "Note", NotebookPen] as const] : []),
    ...(askAbout.length ? [["question", "Question", MessageCircleQuestion] as const, ["task", "Task", ListTodo] as const] : []),
  ];
  const added = (words: string) => { setAdding(null); toast.success(words); refresh(); };

  return (
    <section aria-label="Timeline" className="min-w-0 space-y-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        {heading}
        {offers.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger className={buttonVariants({ variant: "outline", className: TAP })}><Plus aria-hidden /> Add</DropdownMenuTrigger>
            {/* The form that opens takes the focus itself. */}
            <DropdownMenuContent align="end" className="w-40" finalFocus={false}>
              {offers.map(([kind, label, Icon]) => <DropdownMenuItem key={kind} className="max-md:min-h-11 pointer-coarse:min-h-11" onClick={() => setAdding(kind)}><Icon aria-hidden /> {label}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {adding === "note" && <NoteForm metricId={metricId} periods={noteOn} onCancel={() => setAdding(null)} onDone={() => added("Note saved")} />}
      {(adding === "question" || adding === "task") && <AskForm key={adding} kind={adding} metricId={metricId} name={metric.name} periods={askAbout} people={people} onCancel={() => setAdding(null)} onDone={() => added(adding === "task" ? "Task assigned" : "Question sent")} />}
      {/* One filter stays chosen: pressing the chosen one again changes nothing. */}
      <ToggleGroup aria-label="Show" value={[filter]} onValueChange={(v) => { if (v[0]) setFilter(v[0] as Filter); }} variant="outline" spacing={0} className="w-full">
        {FILTERS.map(([value, label]) => <ToggleGroupItem key={value} value={value} className="flex-auto px-1.5 max-md:h-11 pointer-coarse:h-11">{label}</ToggleGroupItem>)}
      </ToggleGroup>
      {failed && <LoadFailure error={thrown} words={failed} onRetry={() => start(read)} />}
      {open.length > 0 && (
        <section aria-label="Open">
          <h4 className="text-xs font-medium text-muted-foreground">Open</h4>
          <ul className="divide-y divide-border">{open.map((a) => <li key={a.id}><ActionEntry action={a} about onChanged={refresh} /></li>)}</ul>
        </section>
      )}
      {shown.length > 0 && (
        <ol className="divide-y divide-border border-t border-border">
          {shown.map((p) => (
            <li key={p.period} className="py-1">
              <h4 className="flex min-h-8 items-center justify-between gap-3 text-sm max-md:min-h-11 pointer-coarse:min-h-11">
                {/* The period's page has the history of its value and notes; a period without a value has none. */}
                {p.value === null ? <span className="font-medium">{p.label}</span> : <Link href={periodRecordUrl(metric.slug, p.period)} onClick={() => writePanel(null)} className="inline-flex items-center font-medium underline-offset-4 hover:underline max-md:min-h-11 pointer-coarse:min-h-11">{p.label}</Link>}
                <span className={p.value === null ? "text-xs font-normal text-muted-foreground" : "fig min-w-0 text-right font-semibold [overflow-wrap:anywhere]"}>{p.value === null ? "No value" : said(p.value)}</span>
              </h4>
              {p.entries.length > 0 && (
                <ul className="space-y-2 pb-2">
                  {p.entries.map((e) => (
                    <li key={e.type === "action" ? `a${e.id}` : e.type === "note" ? `n${e.note.id}` : "forecast"}>
                      {e.type === "action" ? <ActionEntry action={e} onChanged={refresh} />
                        : e.type === "note" ? <ValueNoteText note={e.note} metric={metric} numberStyle={numberStyle} />
                          : <div className="border-l-2 border-[var(--border)] pl-3 text-sm [overflow-wrap:anywhere]"><p className="whitespace-pre-wrap">{e.words}</p><p className="mt-0.5 text-xs text-muted-foreground">Note on the forecast</p></div>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {shown.length === 0 && open.length === 0 && <p className="text-sm text-muted-foreground">{filter === "all" ? "Nothing here yet." : `No ${FILTERS.find(([f]) => f === filter)![1].toLowerCase()}${earlier ? " in these periods" : " yet"}.`}</p>}
      {earlier && <Button type="button" variant="outline" className={`w-full ${TAP}`} disabled={reading} onClick={() => { wanted.current = pages.length + 1; start(read); }}>{reading ? "Loading…" : "Show earlier"}</Button>}
    </section>
  );
}

/** A Question or Task that opens in place to its Thread; `about` names its period where no heading does. */
function ActionEntry({ action: a, about, onChanged }: { action: TimelineAction; about?: boolean; onChanged: () => void }) {
  const facts = [
    a.kind === "task" ? "Task" : "Question", about ? a.periodLabel : null, a.breakdownLabel ? `on ${a.breakdownLabel}` : null,
    a.assigneeName ? (a.kind === "task" ? `for ${a.assigneeName}` : `to ${a.assigneeName}`) : null, a.dueDate && a.status === "open" ? `due ${formatDate(new Date(`${a.dueDate}T00:00:00`))}` : null,
  ].filter(Boolean);
  return (
    <ActionThreadRow id={a.id} status={a.status} kind={a.kind} may={{ markDone: a.mayMarkDone, close: a.mayClose, reopen: a.mayReopen }} onChanged={onChanged}>
      <span className="min-w-0 basis-full pl-7 [overflow-wrap:anywhere]">
        <span className="block">{a.question}</span>
        <span className="block text-xs text-muted-foreground">{facts.join(", ")}</span>
      </span>
    </ActionThreadRow>
  );
}

type Choice = { period: string; label: string; value: string };

/** The period a new entry is about, with its value. */
function PeriodField({ id, periods, value, onChange }: { id: string; periods: Choice[]; value: string; onChange: (period: string) => void }) {
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={id}>About</FieldLabel>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} className="w-full [&_select]:max-md:h-11 [&_select]:pointer-coarse:h-11">
        {periods.map((p) => <NativeSelectOption key={p.period} value={p.period}>{p.label}, {p.value}</NativeSelectOption>)}
      </NativeSelect>
    </Field>
  );
}

/** The frame both forms share: the fields, what was refused, and the two buttons. */
function AddForm({ label, submit, ready, save, onDone, onCancel, children }: { label: string; submit: string; ready: boolean; save: () => Promise<unknown>; onDone: () => void; onCancel: () => void; children: React.ReactNode }) {
  const [refused, setRefused] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      aria-label={label}
      className="space-y-3 rounded-[var(--radius-card)] border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const r = await save();
            if (isActionError(r)) setRefused(r.error); else onDone();
          } catch { setRefused(UNEXPECTED); }
        });
      }}
    >
      {children}
      {refused && <p role="alert" className="text-sm text-destructive">{refused}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className={TAP} onClick={onCancel}>Cancel</Button>
        <Button type="submit" className={TAP} disabled={pending || !ready}>{pending ? "Saving…" : submit}</Button>
      </div>
    </form>
  );
}

function NoteForm({ metricId, periods, onDone, onCancel }: { metricId: number; periods: Choice[]; onDone: () => void; onCancel: () => void }) {
  const [period, setPeriod] = useState(periods[0]!.period);
  const [words, setWords] = useState("");
  return (
    <AddForm label="Add a note" submit="Save note" ready={Boolean(words.trim())} save={() => writeNote(metricId, period, words)} onDone={onDone} onCancel={onCancel}>
      <PeriodField id={useId()} periods={periods} value={period} onChange={setPeriod} />
      <ValueNoteField value={words} onChange={(e) => setWords(e.target.value)} autoFocus />
    </AddForm>
  );
}

function AskForm({ kind, metricId, name, periods, people, onDone, onCancel }: { kind: "question" | "task"; metricId: number; name: string; periods: Choice[]; people: Timeline["people"]; onDone: () => void; onCancel: () => void }) {
  const id = useId();
  const [period, setPeriod] = useState(periods[0]!.period);
  const [assignee, setAssignee] = useState(people[0]!.id);
  const [due, setDue] = useState("");
  // Null until the person types: then their own words stay when they choose another period.
  const [typed, setTyped] = useState<string | null>(null);
  const when = periods.find((p) => p.period === period)?.label ?? "";
  const text = typed ?? (kind === "task" ? `Look into ${name} for ${when}` : `What happened with ${name} in ${when}?`);
  return (
    <AddForm
      label={kind === "task" ? "Assign a task" : "Ask a question"} submit={kind === "task" ? "Assign task" : "Send question"} ready={Boolean(text.trim())}
      save={() => assignInPlace({ metricId, period, assigneeId: assignee, kind, text, due: kind === "task" && due ? due : null })} onDone={onDone} onCancel={onCancel}
    >
      {/* One under the other: side by side, a narrow panel cuts the value or the name. */}
      <div className="space-y-3">
        <PeriodField id={`${id}-period`} periods={periods} value={period} onChange={setPeriod} />
        <Field className="gap-1">
          <FieldLabel htmlFor={`${id}-who`}>{kind === "task" ? "Assign to" : "Ask"}</FieldLabel>
          <NativeSelect id={`${id}-who`} value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full [&_select]:max-md:h-11 [&_select]:pointer-coarse:h-11">
            {people.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.me ? "Me" : p.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <Textarea aria-label={kind === "task" ? "Task" : "Question"} value={text} onChange={(e) => setTyped(e.target.value)} rows={3} autoFocus />
      {kind === "task" && (
        <Field className="gap-1">
          <FieldLabel htmlFor={`${id}-due`}>Due (optional)</FieldLabel>
          <Input id={`${id}-due`} type="date" value={due} min={format(new Date(), "yyyy-MM-dd")} onChange={(e) => setDue(e.target.value)} className="max-md:h-11 pointer-coarse:h-11" />
        </Field>
      )}
    </AddForm>
  );
}
