"use client";
// The Analyze page (GLOSSARY: Analyze, Method, Earlier answers; spec 0153): one thing on the screen at a time. Pick a Metric, pick a
// question, give what the question needs, read the answer. Which questions exist for a pick, and every check, are the core's.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { OfferedQuestion, PickerRun } from "@ziffr/core/analysis-picker";
import type { EarlierAnswerView } from "@ziffr/core/earlier-answers";
import type { WorkspaceDesign } from "@ziffr/core/view-designs";
import { designTemplate } from "@/views/templates";
import type { CanvasData as Data } from "@ziffr/core/types";
import { WidgetBody } from "@/views/widget-body";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { analyzeData, analyzeQuestions, analyzeRemember, pickerRun } from "@/app/picker-actions";
import { canvasAdd } from "../canvas-actions";
import { Answer, type Done, type Writing } from "./answer";
import { ShortHelp } from "./short-help";
import { StandingEntry } from "./standing-entry";
import { askFirst, split, withEarlier, wordsFor } from "./words";

/** A Metric that can be picked: `from` names the other team of an Offered Metric, which may first have to be put on the canvas. */
export type Pickable = { id: number; name: string; slug: string | null; from?: string };

type Request = { entry: string; slots: Record<string, number[]>; settings: Record<string, string> };
type View =
  | { at: "pick" }
  | { at: "questions"; more: boolean }
  | { at: "input"; q: OfferedQuestion }
  | { at: "answer"; q: OfferedQuestion | null; ids: number[]; request: Request; result: PickerRun }
  | { at: "recipe"; design: WorkspaceDesign; ids: number[]; data: Data }
  | { at: "past" };

/** The most Metrics any question takes: twelve side by side. */
const MOST = 12;

const text = (s: Record<string, number | string>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)]));

/** The whole flow of the Analyze page, on one column. */
export function OneQuestion({ numbers, start: first, openMore, own = null, recent, earlier: kept, recipes, developer, writes, full, writing, found, quiet }: {
  numbers: Pickable[];
  /** The Metrics a link came with. */
  start: number[];
  openMore: boolean;
  /** A question of this Workspace a link came with. */
  own?: number | null;
  /** Suggested first: used lately. */
  recent: number[];
  earlier: EarlierAnswerView[];
  recipes: WorkspaceDesign[];
  /** Whether the person has Developer tools switched on. */
  developer: boolean;
  /** Whether the person may write a question of their own (Owner or Admin). */
  writes: boolean;
  /** Whether the plan includes all sixteen questions (Where does each stand? follows them). */
  full: boolean;
  writing: Writing;
  /** The line about what Ziffr found, at the top of the first step. */
  found?: React.ReactNode;
  /** Offered Metrics and the note on Heads-ups, quietly under the search. */
  quiet?: React.ReactNode;
}) {
  const [picked, setPicked] = useState<number[]>(first);
  const [view, setView] = useState<View>(first.length ? { at: "questions", more: openMore } : { at: "pick" });
  const [query, setQuery] = useState("");
  // A question of this Workspace chosen before its Metrics.
  const [wanted, setWanted] = useState<WorkspaceDesign | null>(() => (first.length ? null : recipes.find((r) => r.id === own) ?? null));
  const [earlier, setEarlier] = useState(kept);
  const [list, setList] = useState<Awaited<ReturnType<typeof analyzeQuestions>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const asked = useRef(0);
  const heading = useRef<HTMLDivElement>(null);
  const byId = new Map(numbers.map((n) => [n.id, n]));
  const nameOf = (id: number) => byId.get(id)?.name ?? "a Metric";
  const others = [...new Set([...recent, ...numbers.filter((n) => !n.from).map((n) => n.id)])].filter((i) => !picked.includes(i)).slice(0, MOST);
  const key = picked.join(",");

  useEffect(() => {
    if (!key) return;
    const n = ++asked.current;
    setList(null);
    setFailed(false);
    analyzeQuestions(picked, others).then((l) => { if (n === asked.current) setList(l); }, () => { if (n === asked.current) setFailed(true); });
    // The others only follow from what is picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // A new screen starts at its top, for the eye and for a screen reader.
  useEffect(() => { heading.current?.focus(); }, [view.at]);

  const run = useCallback((q: OfferedQuestion | null, request: Request, ids: number[]) => start(async () => {
    const result = await pickerRun(request);
    setView({ at: "answer", q, ids, request, result });
    if (!result.ok) return;
    const a = { question: request.entry, metricIds: ids, slots: request.slots, settings: request.settings };
    setEarlier((l) => withEarlier(l, { ...a, names: ids.map((i) => byId.get(i)?.name ?? "") }));
    await analyzeRemember(a).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  const ask = (q: OfferedQuestion) => {
    if (q.ask || askFirst(q.id, q.settings).length) return setView({ at: "input", q });
    run(q, { entry: q.id, slots: q.defaults, settings: {} }, [...new Set(Object.values(q.defaults).flat())]);
  };

  const pick = (n: Pickable) => start(async () => {
    if (n.from) await canvasAdd([n.id]);
    setPicked((p) => (p.includes(n.id) ? p : [...p, n.id]));
    setQuery("");
    if (wanted) {
      const ids = picked.includes(n.id) ? picked : [...picked, n.id];
      if (ids.length < needed(wanted)) return;
      setWanted(null);
      return showRecipe(wanted, ids);
    }
    setView({ at: "questions", more: false });
  });

  const drop = (id: number) => {
    const left = picked.filter((i) => i !== id);
    setPicked(left);
    setView(left.length ? { at: "questions", more: false } : { at: "pick" });
  };

  const back = () => {
    if (wanted) { setWanted(null); return setPicked([]); }
    if (view.at === "past") return setView(picked.length ? { at: "questions", more: false } : { at: "pick" });
    if (view.at === "pick" && picked.length) return setView({ at: "questions", more: false });
    if (view.at === "questions") return view.more ? setView({ at: "questions", more: false }) : drop(picked[picked.length - 1]);
    setView({ at: "questions", more: false });
  };

  const reset = () => { setWanted(null); setPicked([]); setList(null); setView({ at: "pick" }); };
  const about = picked.length === 1 ? nameOf(picked[0]) : "these";

  const openPast = (a: EarlierAnswerView) => {
    const design = a.question.startsWith("recipe:") ? recipes.find((r) => `recipe:${r.id}` === a.question) : undefined;
    setWanted(null);
    setPicked(a.metricIds);
    if (design) return start(async () => setView({ at: "recipe", design, ids: a.metricIds, data: await analyzeData(a.metricIds) }));
    if (a.question.startsWith("recipe:")) return setView({ at: "questions", more: true });
    run(null, { entry: a.question, slots: a.slots, settings: text(a.settings) }, a.metricIds);
  };

  const showRecipe = async (design: WorkspaceDesign, ids: number[]) => {
    setView({ at: "recipe", design, ids, data: await analyzeData(ids) });
    const a = { question: `recipe:${design.id}`, metricIds: ids, slots: {}, settings: {} };
    setEarlier((l) => withEarlier(l, { ...a, names: ids.map(nameOf) }));
    await analyzeRemember(a).catch(() => {});
  };
  const runRecipe = (design: WorkspaceDesign) => start(() => showRecipe(design, picked));
  const needed = (r: WorkspaceDesign) => r.body.analysis?.slots.length ?? 1;

  const needle = query.trim().toLowerCase();
  const suggested = [...new Set([...recent, ...numbers.map((n) => n.id)])].flatMap((i) => byId.get(i) ?? []).filter((n) => !picked.includes(n.id));
  const shown = needle ? numbers.filter((n) => !picked.includes(n.id) && n.name.toLowerCase().includes(needle)).slice(0, 10) : suggested.slice(0, 4);
  const mine = list?.picked.length ? recipes.filter((r) => r.body.analysis?.slots.length === picked.length) : [];

  const button = (title: string, line: string, onClick: () => void, id: string) => (
    <li key={id}>
      <Button type="button" variant="outline" disabled={pending} onClick={onClick} className="h-auto min-h-14 w-full flex-col items-start gap-0.5 px-4 py-3 text-left whitespace-normal">
        <span dir="auto" className="font-semibold break-words">{title}</span>
        {line && <span className="text-sm font-normal text-muted-foreground">{line}</span>}
      </Button>
    </li>
  );

  return (
    <div className="mx-auto w-full max-w-xl space-y-5">
      {/* Only where it holds a button: an empty row would push the page down. */}
      {(view.at !== "pick" || picked.length > 0 || earlier.length > 0) && <div className="flex min-h-11 items-center justify-between gap-2">
        {view.at === "pick" && !picked.length && !wanted ? <span /> : <Button type="button" variant="ghost" onClick={back} className="min-h-11 gap-1.5"><ArrowLeft aria-hidden />Back</Button>}
        {view.at !== "past" && earlier.length > 0 && <Button type="button" variant="ghost" onClick={() => setView({ at: "past" })} className="min-h-11">Earlier answers</Button>}
      </div>}
      <div ref={heading} tabIndex={-1} className="sr-only" />

      {view.at === "pick" && (
        <div className="space-y-5">
          {!picked.length && !wanted && found}
          <div className="space-y-1">
            <h1 dir="auto" className="text-2xl font-semibold text-balance break-words">{wanted ? wanted.name : picked.length ? `Which Metric should we put next to ${nameOf(picked[0])}?` : "Which Metric are you curious about?"}</h1>
            {wanted && <p dir="auto" className="text-muted-foreground">{wanted.body.description} {needed(wanted) === 1 ? "Pick a Metric." : `Pick ${needed(wanted)} Metrics${picked.length ? `, ${needed(wanted) - picked.length} to go` : ""}.`}</p>}
            {!picked.length && !wanted && <p className="text-muted-foreground">Pick one, then ask about it.</p>}
          </div>
          <Input type="search" aria-label="Type a name" placeholder="Type a name" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 text-base" />
          <ul className="space-y-2">{shown.map((n) => button(n.name, n.from ? `From ${n.from}` : "", () => pick(n), String(n.id)))}</ul>
          {shown.length === 0 && <p className="text-muted-foreground">{numbers.length ? "Nothing by that name." : "There are no Metrics here yet."}</p>}
          {!picked.length && !wanted && recipes.length > 0 && (
            <section aria-labelledby="own-questions" className="space-y-2 pt-2">
              <h2 id="own-questions" className="text-lg font-semibold">Questions of this Workspace</h2>
              <ul className="space-y-2">{recipes.map((r) => button(r.name, [r.body.description, `Needs ${needed(r)} ${needed(r) === 1 ? "Metric" : "Metrics"}.`].filter(Boolean).join(" "), () => setWanted(r), `own:${r.id}`))}</ul>
            </section>
          )}
          {!picked.length && !wanted && quiet}
        </div>
      )}

      {view.at === "questions" && (
        <>
          <ul aria-label="Picked Metrics" className="flex flex-wrap gap-2">
            {picked.map((id) => (
              <li key={id}><Button type="button" variant="secondary" onClick={() => drop(id)} aria-label={`Remove ${nameOf(id)}`} className="min-h-11 max-w-full rounded-full"><span dir="auto" className="truncate">{nameOf(id)}</span> <span aria-hidden>✕</span></Button></li>
            ))}
            {picked.length < MOST && <li><Button type="button" variant="ghost" onClick={() => setView({ at: "pick" })} className="min-h-11">+ Add another Metric</Button></li>}
          </ul>
          <h1 className="text-2xl font-semibold text-balance break-words">What do you want to know about {about}?</h1>
          {failed && <p role="alert" className="text-muted-foreground">The questions could not be loaded. Reload the page to try again.</p>}
          {!failed && !list && <p className="text-muted-foreground">Looking at the Metrics…</p>}
          {list && (() => {
            const { main, more } = split(list.questions);
            const standing = full && picked.length >= 3 && list.picked.length > 0;
            const hasMore = more.length > 0 || mine.length > 0 || standing || writes;
            const show = view.more ? [...main, ...more] : main;
            return (
              <>
                <ul className="space-y-2">{show.map((q) => button(wordsFor(q.id, q.name).title, wordsFor(q.id).line, () => ask(q), q.id))}</ul>
                {list.questions.length === 0 && (
                  <div className="space-y-2 text-muted-foreground">
                    <p>{list.short?.short ? list.short.short.words : "No question fits these Metrics yet. More periods with a value for each Metric would help."}</p>
                    {list.short && <ShortHelp entry={list.short} />}
                  </div>
                )}
                {view.more && (
                  <>
                    <ul className="space-y-2">{mine.map((r) => button(r.name, r.body.description ?? "A question of this Workspace.", () => runRecipe(r), `recipe:${r.id}`))}</ul>
                    {standing && <StandingEntry key={key} canvas={list.picked} />}
                    {writes && <Button nativeButton={false} render={<Link href="/developer-tools/design?question=1" />} variant="link" className="min-h-11 px-0">Write your own question</Button>}
                  </>
                )}
                {!view.more && hasMore && <Button type="button" variant="ghost" onClick={() => setView({ at: "questions", more: true })} className="min-h-11">More questions</Button>}
              </>
            );
          })()}
        </>
      )}

      {view.at === "input" && <Inputs key={view.q.id} q={view.q} name={nameOf(picked[0])} first={picked[0]} nameOf={nameOf} pending={pending} onRun={(slots, settings) => run(view.q, { entry: view.q.id, slots, settings }, [...new Set(Object.values(slots).flat())])} />}

      {view.at === "answer" && (
        <>
          <p dir="auto" className="text-sm text-muted-foreground">{view.ids.map(nameOf).join(", ")} · {wordsFor(view.request.entry).title}</p>
          {view.result.ok ? (
            <Answer key={JSON.stringify(view.request)} done={view.result as Done} title={wordsFor(view.request.entry).title} name={nameOf(view.ids[0])} slug={byId.get(view.ids[0])?.from ? null : byId.get(view.ids[0])?.slug ?? null} developer={developer} writing={writing}>
              {view.q && <Optional q={view.q} values={view.request.settings} pending={pending} onRun={(settings) => run(view.q, { ...view.request, settings }, view.ids)} />}
            </Answer>
          ) : (
            <h1 className="text-xl font-semibold">{view.result.message}</h1>
          )}
        </>
      )}

      {view.at === "recipe" && (
        <>
          <p dir="auto" className="text-sm text-muted-foreground">{view.ids.map(nameOf).join(", ")}</p>
          <h1 className="text-2xl font-semibold break-words">{view.design.name}</h1>
          {view.design.body.description && <p dir="auto" className="text-muted-foreground break-words">{view.design.body.description}</p>}
          <div className="h-96 min-w-0">
            <WidgetBody widget={{ id: 0, template: "design", metric_ids: view.ids, title: null, settings: { ...designTemplate(view.design.body).settings, design: { id: view.design.id, body: view.design.body } } } as unknown as React.ComponentProps<typeof WidgetBody>["widget"]} data={view.data} />
          </div>
        </>
      )}

      {(view.at === "answer" || view.at === "recipe") && (
        <div className="flex flex-col items-start gap-1">
          <Button type="button" variant="link" onClick={() => setView({ at: "questions", more: false })} className="min-h-11 px-0 whitespace-normal">Ask something else about {about}</Button>
          <Button type="button" variant="link" onClick={reset} className="min-h-11 px-0">Start with another Metric</Button>
        </div>
      )}

      {view.at === "past" && (
        <>
          <h1 className="text-2xl font-semibold">Earlier answers</h1>
          <ul className="space-y-2">
            {earlier.map((a) => button(a.names.join(", "), a.question.startsWith("recipe:") ? recipes.find((r) => `recipe:${r.id}` === a.question)?.name ?? "A question of this Workspace" : wordsFor(a.question).title, () => openPast(a), `${a.question}:${a.metricIds.join(",")}`))}
          </ul>
        </>
      )}
    </div>
  );
}

// What a question needs before it can run, on one small screen: further Metrics (ticked to begin with) and the values it must have.
function Inputs({ q, name, first, nameOf, pending, onRun }: { q: OfferedQuestion; name: string; first: number; nameOf: (id: number) => string; pending: boolean; onRun: (slots: Record<string, number[]>, settings: Record<string, string>) => void }) {
  const needed = askFirst(q.id, q.settings);
  const [chosen, setChosen] = useState<number[]>(q.ask ? q.ask.candidates.slice(0, q.ask.many.max) : []);
  const [values, setValues] = useState<Record<string, string>>({});
  const [latest, setLatest] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    analyzeData([first]).then((d) => { const v = d.series[first]?.at(-1)?.value; if (live && v !== undefined && v !== null) setLatest(String(v)); }, () => {});
    return () => { live = false; };
  }, [first]);
  const either = q.id === "what-if";
  const ready = (!q.ask || chosen.length >= q.ask.many.min) && (either ? needed.some((s) => values[s.id]) : needed.every((s) => values[s.id]));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) onRun(q.ask ? { ...q.defaults, [q.ask.slot]: chosen } : q.defaults, Object.fromEntries(Object.entries(values).filter(([, v]) => v))); }}>
      <p dir="auto" className="text-sm text-muted-foreground">{name}</p>
      <h1 className="text-2xl font-semibold text-balance">{needed[0]?.question ?? wordsFor(q.id, q.name).title}</h1>
      {needed.map((s, i) => (
        <label key={s.id} className="block space-y-1">
          <span className={i ? "text-sm" : "sr-only"}>{s.question}</span>
          <Input type={s.kind === "date" ? "date" : "text"} inputMode={s.kind === "date" ? undefined : "decimal"} value={values[s.id] ?? ""} onChange={(e) => setValues({ ...values, [s.id]: e.target.value })} className="h-11 text-base" />
        </label>
      ))}
      {latest && needed.some((s) => s.kind === "number") && <p className="text-sm text-muted-foreground">The latest is {latest}.</p>}
      {q.ask && (
        <fieldset>
          <legend className="mb-1 text-sm text-muted-foreground">Which Metrics should we look at?</legend>
          {q.ask.candidates.map((id) => (
            <label key={id} className="flex min-h-11 items-center gap-2">
              <NativeCheckbox checked={chosen.includes(id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, id] : chosen.filter((i) => i !== id))} />
              <span dir="auto" className="break-words">{nameOf(id)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <Button type="submit" disabled={!ready || pending} className="min-h-11">Show me</Button>
    </form>
  );
}

// The inputs a question can do without, on the answer itself: filled in, the question is asked again.
function Optional({ q, values, pending, onRun }: { q: OfferedQuestion; values: Record<string, string>; pending: boolean; onRun: (settings: Record<string, string>) => void }) {
  const first = askFirst(q.id, q.settings).map((s) => s.id);
  const optional = q.settings.filter((s) => !first.includes(s.id));
  const [typed, setTyped] = useState(values);
  if (!optional.length) return null;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onRun(Object.fromEntries(Object.entries(typed).filter(([, v]) => v))); }}>
      {optional.map((s) => (
        <label key={s.id} className="block space-y-1 text-sm">
          <span>{s.question}</span>
          <Input type={s.kind === "date" ? "date" : "text"} inputMode={s.kind === "date" ? undefined : "decimal"} value={typed[s.id] ?? ""} onChange={(e) => setTyped({ ...typed, [s.id]: e.target.value })} className="h-11 text-base" />
        </label>
      ))}
      <Button type="submit" variant="outline" disabled={pending} className="min-h-11">Check</Button>
    </form>
  );
}
