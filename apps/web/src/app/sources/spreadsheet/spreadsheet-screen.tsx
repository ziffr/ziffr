"use client";
// Numbers where they are (spec 0147; GLOSSARY: Spreadsheet Source, Place in a file): drop a file, show once where each
// number is, check the values and send them. The file is read here in the browser and never sent. Only confirmed values,
// their periods and the labels of confirmed Places leave; the core checks who may send what.
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { CellAddress, NamePairing, Place, PlaceSettings, ReadingContext, ReadRefusal, Workbook } from "@ziffr/core/spreadsheet-source";
import type { Book } from "@ziffr/core/spreadsheet-reading-file";
import type { SpreadsheetRecordResult } from "@ziffr/core/spreadsheet-sources";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readingContextAction, savePlacesAction, sendValuesAction } from "./actions";
import { ActualsChoice } from "./actuals-choice";
import { CheckStage } from "./check-stage";
import { Grid } from "./grid";
import { cellAt, guessActuals, guessReading, PLAIN_SETTINGS } from "./guess";
import { openInWorker } from "./open-in-worker";
import { PlaceEditor } from "./place-editor";
import { CARD, periodText, type ScreenMetric } from "./shared";

/** One of the person's own Spreadsheet Sources, with what reading it needs. */
export type KnownSource = { id: number; places: Place[]; names: NamePairing[]; context: ReadingContext };

type Tools = typeof import("@ziffr/core/spreadsheet-reading") & { cellName: (row: number, col: number) => string };
type Loaded = { tools: Tools; books: Workbook[]; book: Book; today: string };
type Question = { name: string; at: CellAddress; ids: number[] };
type Editing = { metricId: number; pick?: CellAddress; override: Partial<PlaceSettings> };
type Target = "value" | "dateCell" | "flagLine";

const REFUSALS: Record<ReadRefusal, string> = {
  too_large: "This file is too big. Try a smaller one.",
  unpacked_too_large: "This file holds far more than it looks like, so we did not open it.",
  too_many_tabs: "This file has too many tabs.",
  too_many_rows: "This file has too many rows.",
  too_many_columns: "This file has too many columns.",
  password_protected: "This file is locked with a password. Save a copy without one and try again.",
  unreadable: "We could not read this file. Is it a spreadsheet (.xlsx, .xls, .ods or .csv)?",
  too_involved: "This file took too much to read, so we stopped. Use a smaller file that holds your numbers.",
};

const keyOf = (v: { metricId: number; period: string | null }) => `${v.metricId}|${v.period}`;
/** The cells a click may mean: the cell itself if it holds a number, else the numbers beside or below a label. */
function candidates(book: Book, at: CellAddress, reading: Tools): CellAddress[] {
  if (cellAt(book, at)?.t === "n") return [at];
  const m = /^([A-Z]+)(\d+)$/.exec(at.cell);
  const sheet = book.sheets.find((s) => s.name === at.tab);
  if (!m || !sheet) return [at];
  const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const row = Number(m[2]) - 1;
  const right = [...(sheet.rows.get(row) ?? [])].filter(([c, cell]) => c > col && cell.t === "n").map(([c]) => c).sort((a, b) => b - a);
  const below = [...sheet.rows].filter(([r, cells]) => r > row && cells.get(col)?.t === "n").map(([r]) => r).sort((a, b) => b - a);
  const cellName = (r: number, c: number) => ({ tab: at.tab, cell: reading.cellName(r, c) });
  return [...right.slice(0, 24).map((c) => cellName(row, c)), ...below.slice(0, 24).map((r) => cellName(r, col)), at];
}

/** A Place from a click: the first reading of the candidates that works, else one single figure. */
function placeFrom(loaded: Loaded, metric: ScreenMetric, pick: CellAddress, settings: PlaceSettings) {
  const reader = loaded.tools.spreadsheetReader;
  const cells = candidates(loaded.book, pick, loaded.tools);
  const tries = cells.map((at) => ({ at, result: reader.placeAt(loaded.books[0], metric, at, settings, loaded.today) }));
  const good = tries.find((t) => t.result.ok && t.result.preview.length > 0) ?? tries.find((t) => t.result.ok);
  if (good) return { ...good, settings };
  const last = tries[0];
  // No dates above or beside it: one single figure, if it has a label to its left.
  if (!settings.dateRule && !last.result.ok && (last.result.reason === "period_missing" || last.result.reason === "not_found")) {
    const single: PlaceSettings = { ...settings, dateRule: { kind: "last_completed" } };
    const result = reader.placeAt(loaded.books[0], metric, last.at, single, loaded.today);
    if (result.ok) return { at: last.at, settings: single, result };
  }
  return { ...last, settings };
}

/** The settings of the Place being shown: guessed from the file, then what the person chose. */
function settingsFor(loaded: Loaded, metric: ScreenMetric, edit: Editing, actuals: PlaceSettings["actuals"] | null) {
  if (!edit.pick) return null;
  const sheet = loaded.book.sheets.find((s) => s.name === edit.pick!.tab);
  const base: PlaceSettings = { ...PLAIN_SETTINGS, periodLength: metric.period, actuals: guessActuals(sheet) };
  const own = { ...base, ...edit.override, ...(actuals ? { actuals } : {}) };
  const first = placeFrom(loaded, metric, edit.pick, own);
  if (!first.result.ok) return first;
  const guessed = guessReading(loaded.book, first.at, metric.name, first.result.preview);
  return placeFrom(loaded, metric, edit.pick, { ...own, ...guessed, ...edit.override });
}

/** The names on a file's `Ziffr` tab, with the cell each would be read at. */
function ziffrRows(book: Book, tools: Tools): { name: string; at: CellAddress }[] {
  const sheet = book.sheets.find((s) => s.name.trim().toLowerCase() === "ziffr");
  if (!sheet) return [];
  const rows = [...sheet.rows].sort(([a], [b]) => a - b);
  return rows.slice(1).flatMap(([r, cells]) => {
    const first = cells.get(0);
    return first?.t === "s" && first.s?.trim() ? [{ name: first.s.trim(), at: { tab: sheet.name, cell: tools.cellName(r, 0) } }] : [];
  }).slice(0, 200);
}

/** The whole flow for a dropped file. */
export function SpreadsheetScreen({ metrics, sources, fixedSourceId }: { metrics: ScreenMetric[]; sources: KnownSource[]; fixedSourceId?: number }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refusal, setRefusal] = useState<ReadRefusal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [context, setContext] = useState<ReadingContext>({ today: "", previous: [], confirmed: [] });
  const [places, setPlaces] = useState<Place[]>([]);
  const [dirty, setDirty] = useState<number[]>([]);
  const [pairings, setPairings] = useState<NamePairing[]>([]);
  const [newNames, setNewNames] = useState<NamePairing[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Map<number, CellAddress>>(new Map());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [actuals, setActuals] = useState<PlaceSettings["actuals"] | null>(null);
  const [words, setWords] = useState("Actual");
  const [target, setTarget] = useState<Target>("value");
  const [stage, setStage] = useState<"map" | "check" | "sent">("map");
  const [ticked, setTicked] = useState<string[]>([]);
  const [notKnown, setNotKnown] = useState(false);
  const [sent, setSent] = useState<{ recorded: number; results: SpreadsheetRecordResult[] } | null>(null);
  const fileId = useId();
  const input = useRef<HTMLInputElement>(null);
  // Saves run one after the other, so that a second one adds to the Source the first one created.
  const saved = useRef<Promise<unknown>>(Promise.resolve());
  const savedId = useRef<number | null>(null);

  // A file chosen before the page was ready to hear of it is read once it is.
  useEffect(() => {
    const files = input.current?.files;
    if (files?.length) void drop([...files]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metricOf = (id: number) => metrics.find((m) => m.id === id);
  const nameOf = (id: number) => metricOf(id)?.name ?? "A number";

  async function drop(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    setRefusal(null);
    setLoaded(null);
    try {
      const reading = await import("@ziffr/core/spreadsheet-reading");
      const { cellName } = await import("@ziffr/core/spreadsheet-reading-places");
      const tools: Tools = { ...reading, cellName };
      const books: Workbook[] = [];
      let grid: Book | null = null;
      for (const f of files.slice(0, 5)) {
        const modified = new Date(f.lastModified).toISOString();
        // Parsed in a worker: whatever a file does to the parser ends the worker, not this page.
        const opened = await openInWorker({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), modified });
        if (!opened.ok) return setRefusal(opened.refusal);
        books.push(tools.workbookOf(opened.book, modified));
        grid ??= opened.book;
      }
      if (!grid) return setRefusal("unreadable");
      // "Today" is the person's own day.
      const today = new Date().toLocaleDateString("en-CA");
      open({ tools, books, book: grid, today });
    } catch {
      setRefusal("unreadable");
    } finally {
      setBusy(false);
    }
  }

  /** Looks for a Source that fits the file, reads its `Ziffr` tab, and goes to the check or to showing where numbers are. */
  function open(file: Loaded) {
    const reader = file.tools.spreadsheetReader;
    const tries = (fixedSourceId ? sources.filter((s) => s.id === fixedSourceId) : sources)
      .map((s) => ({ s, reading: reader.find(file.books, s, { ...s.context, today: file.today }) }))
      .filter((t) => t.reading.recognised)
      .sort((a, b) => b.reading.values.length - a.reading.values.length);
    const known = tries[0]?.s ?? sources.find((s) => s.id === fixedSourceId) ?? null;
    let next = known?.places ?? [];
    const changed: number[] = [];
    const asked: Question[] = [];
    const missing: string[] = [];
    const paired: NamePairing[] = [];
    for (const row of ziffrRows(file.book, file.tools)) {
      const match = reader.matchName(row.name, metrics, known?.names ?? []);
      if (match.kind === "ambiguous") asked.push({ ...row, ids: match.metricIds });
      else if (match.kind === "unknown") missing.push(row.name);
      else {
        const place = namedPlace(file, match.metricId, row.at);
        if (!place) continue;
        paired.push({ name: row.name, metricId: match.metricId });
        if (JSON.stringify(place) !== JSON.stringify(next.find((p) => p.metricId === place.metricId))) changed.push(place.metricId);
        next = [...next.filter((p) => p.metricId !== place.metricId), place];
      }
    }
    const suggestions = reader.suggestPlaces(file.books[0], metrics).filter((s) => !next.some((p) => p.metricId === s.metricId));
    setLoaded(file);
    setSourceId(known?.id ?? null);
    savedId.current = known?.id ?? null;
    setContext(known?.context ?? { today: file.today, previous: [], confirmed: [] });
    setPlaces(next);
    setDirty(changed);
    setPairings([...(known?.names ?? []), ...paired]);
    setNewNames(paired);
    setQuestions(asked);
    setUnknown(missing);
    setDrafts(new Map(suggestions.map((s) => [s.metricId, s.at])));
    setEditing(null);
    setActuals(null);
    setTarget("value");
    setTicked([]);
    setSent(null);
    setNotKnown(!!fixedSourceId && tries.length === 0);
    setStage((tries.length > 0 || (next.length > 0 && missing.length === 0 && !known && suggestions.length === 0)) && asked.length === 0 ? "check" : "map");
  }

  function namedPlace(file: Loaded, metricId: number, at: CellAddress): Place | null {
    const metric = metrics.find((m) => m.id === metricId);
    if (!metric) return null;
    const settings: PlaceSettings = { ...PLAIN_SETTINGS, periodLength: metric.period };
    const { result, at: cell } = placeFrom(file, metric, at, settings);
    if (!result.ok) return null;
    const percent = !!cellAt(file.book, cell)?.z?.includes("%");
    if (!percent) return result.place;
    const again = placeFrom(file, metric, at, { ...settings, percent });
    return again.result.ok ? again.result.place : result.place;
  }

  function choose(question: Question, metricId: number) {
    if (!loaded) return;
    const place = namedPlace(loaded, metricId, question.at);
    setQuestions((q) => q.filter((x) => x !== question));
    if (!place) return setError(`We could not find the figures for “${question.name}” on the tab.`);
    const pairing = { name: question.name, metricId };
    setPlaces((p) => [...p.filter((x) => x.metricId !== metricId), place]);
    setDirty((d) => [...d, metricId]);
    setPairings((p) => [...p, pairing]);
    setNewNames((n) => [...n, pairing]);
  }

  async function freshContext(id: number) {
    const got = await readingContextAction(id);
    if ("error" in got) setError(got.error);
    else setContext(got);
  }

  /** Saves what changed; answers the Source's id, or null when it was refused. */
  function save(extra: Place[], names: NamePairing[]): Promise<number | null> {
    const changed = places.filter((p) => dirty.includes(p.metricId) && !extra.some((e) => e.metricId === p.metricId));
    const next = saved.current.then(async () => {
      const done = await savePlacesAction(savedId.current, [...extra, ...changed], names);
      if ("error" in done) {
        setError(done.error);
        return null;
      }
      savedId.current = done.id;
      setSourceId(done.id);
      setDirty([]);
      setNewNames([]);
      return done.id;
    });
    saved.current = next.catch(() => null);
    return next;
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const metric = editing ? metricOf(editing.metricId) : undefined;
  const shownPlace = loaded && editing && metric ? settingsFor(loaded, metric, editing, actuals) : null;
  const change = (patch: Partial<PlaceSettings>) => setEditing((e) => (e ? { ...e, override: { ...(shownPlace?.settings ?? {}), ...patch } } : e));

  /** Shows the Place as confirmed at once and saves it behind; a refusal takes it back. */
  function savePlace() {
    if (!shownPlace?.result.ok || !editing) return;
    const { place } = shownPlace.result;
    const before = places.find((p) => p.metricId === place.metricId);
    const without = (all: Place[]) => all.filter((p) => p.metricId !== place.metricId);
    setPlaces((all) => [...without(all), place]);
    setEditing(null);
    setTarget("value");
    setError(null);
    void save([place], newNames)
      .then(async (id) => {
        if (id === null) return setPlaces((all) => (before ? [...without(all), before] : without(all)));
        await freshContext(id);
      })
      .catch(() => setError("That did not work. Check your connection and try again."));
  }

  function pickCell(at: CellAddress) {
    if (!loaded) return;
    if (target === "flagLine") {
      setActuals({ kind: "flag_line", cell: at, words: words.split(",").map((w) => w.trim()).filter(Boolean) });
      setTarget("value");
      return;
    }
    if (target === "dateCell") {
      change({ dateRule: { kind: "cell", cell: at } });
      setTarget("value");
      return;
    }
    setEditing((e) => (e ? { ...e, pick: at } : e));
  }

  /** The person's actuals rule counts for every Place of this file. */
  function chooseActuals(rule: PlaceSettings["actuals"]) {
    setActuals(rule);
    setPlaces((all) => all.map((p) => ({ ...p, settings: { ...p.settings, actuals: rule } })));
    setDirty(places.map((p) => p.metricId));
  }

  const reading = (() => {
    if (!loaded || stage !== "check") return null;
    const source = { id: sourceId ?? 0, places, names: pairings };
    const base = { ...context, today: loaded.today };
    const find = loaded.tools.spreadsheetReader.find;
    const before = find(loaded.books, source, base);
    const extra = ticked.map((k) => ({ metricId: Number(k.split("|")[0]), period: k.split("|")[1] }));
    const after = extra.length ? find(loaded.books, source, { ...base, confirmed: [...base.confirmed, ...extra] }) : before;
    return { values: after.values, held: before.held, source, extra };
  })();

  function send() {
    if (!loaded || !reading) return;
    const out = loaded.tools.spreadsheetReader.outgoing({ recognised: true, values: reading.values, held: reading.held }, reading.source);
    void run(async () => {
      await saved.current;
      const id = dirty.length || newNames.length || savedId.current === null ? await save([], newNames) : savedId.current;
      if (id === null) return;
      const result = await sendValuesAction(id, out.values, reading.extra);
      if ("error" in result) return setError(result.error);
      if (!result.ok) return setError(result.detail);
      setSent(result);
      setStage("sent");
    });
  }

  const actualsKind = actuals?.kind ?? shownPlace?.settings.actuals.kind ?? "up_to_last_completed";

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {metrics.length === 0 ? (
        <p>There is no number you can send values for yet. <Link href="/metrics" className="inline-flex min-h-11 items-center underline">Go to Metrics</Link></p>
      ) : (
        <div className={CARD}>
          <label htmlFor={fileId} className="font-medium">{loaded ? "Choose another file" : "Choose your spreadsheet"}</label>
          <Input ref={input} id={fileId} type="file" multiple data-testid="spreadsheet-file" accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv" className="h-auto min-h-11 py-2 text-base" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void drop(files); }} />
          <p className="text-sm text-muted-foreground">The file stays on this device. Only the values you check are sent.</p>
          {busy && <p role="status">Working…</p>}
          {refusal && <p role="alert" className="text-destructive" data-testid="spreadsheet-refusal" data-code={refusal}>{REFUSALS[refusal]}</p>}
        </div>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}

      {loaded && notKnown && stage !== "sent" && <p role="status" className="font-medium">This does not look like that spreadsheet. Show us where the numbers are, or choose another file.</p>}

      {loaded && stage !== "sent" && questions.map((q) => (
        <div key={q.name} className={CARD} data-testid="spreadsheet-name-question" data-name={q.name}>
          <p className="font-medium [overflow-wrap:anywhere]">Which number is “{q.name}” in your file?</p>
          <div className="flex flex-wrap gap-2">
            {q.ids.map((id, i) => (
              <Button key={id} type="button" variant="outline" className={PHONE_BUTTON} data-testid="spreadsheet-name-choice" data-metric={id} onClick={() => choose(q, id)}>
                {nameOf(id)} ({i + 1} of {q.ids.length})
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">We ask once and remember your answer. <Link href="/metrics" className="underline">See your Metrics</Link> if you are not sure which is which.</p>
        </div>
      ))}
      {loaded && stage !== "sent" && unknown.length > 0 && (
        <p className="text-sm [overflow-wrap:anywhere]">These names on your Ziffr tab are not numbers you can send, so we leave them out: {unknown.join(", ")}.</p>
      )}

      {loaded && stage === "map" && (
        <>
          <div className={CARD}>
            <h2 className="text-lg font-semibold">Where are your numbers?</h2>
            <p className="text-sm">Check what we found, or show us the cell. You only do this once.</p>
            <ul className="flex flex-col gap-2">
              {metrics.map((m) => {
                const confirmed = places.some((p) => p.metricId === m.id);
                const state = confirmed ? "confirmed" : drafts.has(m.id) ? "suggested" : "open";
                return (
                  <li key={m.id} data-testid="spreadsheet-metric" data-metric={m.id} data-state={state} className="flex flex-wrap items-center gap-2 border-b border-border pb-2 last:border-0 last:pb-0">
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block font-medium [overflow-wrap:anywhere]">{m.name}</span>
                      <span className="text-sm text-muted-foreground">{confirmed ? "Done" : state === "suggested" ? "We think we found it" : "Not shown yet"}</span>
                    </span>
                    {state === "suggested" && (
                      <Button type="button" className="h-11" data-testid="spreadsheet-confirm" aria-label={`Look at what we found for ${m.name}`} onClick={() => { setTarget("value"); setEditing({ metricId: m.id, pick: drafts.get(m.id), override: {} }); }}>Look</Button>
                    )}
                    <Button type="button" variant="outline" className="h-11" data-testid="spreadsheet-pick" aria-label={`Show where ${m.name} is`} onClick={() => { setTarget("value"); setEditing({ metricId: m.id, override: places.find((p) => p.metricId === m.id)?.settings ?? {} }); }}>{confirmed ? "Change" : "Show where"}</Button>
                  </li>
                );
              })}
            </ul>
          </div>

          <ActualsChoice kind={actualsKind} picking={target === "flagLine"} words={words} onWords={setWords} onLine={() => setTarget("flagLine")} onRule={(rule) => { setTarget("value"); chooseActuals(rule); }} />

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" className={PHONE_BUTTON} data-testid="spreadsheet-check" disabled={busy || places.length === 0} onClick={() => { setEditing(null); setStage("check"); }}>Check the values</Button>
          </div>
        </>
      )}

      {loaded && stage === "check" && reading && (
        <CheckStage
          values={reading.values} held={reading.held} places={places} nameOf={nameOf} ticked={ticked} onTicked={setTicked} busy={busy}
          onFix={(metricId) => { setTarget("value"); setEditing({ metricId, override: places.find((p) => p.metricId === metricId)?.settings ?? {} }); }}
          onSend={send} onBack={() => setStage("map")}
        />
      )}

      {loaded && stage !== "sent" && (
        <>
          {editing && metric && (
            <PlaceEditor
              metric={metric} picked={!!editing.pick} shown={shownPlace} target={target}
              onChange={change} onDateCell={() => setTarget("dateCell")} onSave={savePlace} onClose={() => { setEditing(null); setTarget("value"); }}
            />
          )}

          {(editing || target !== "value") && <Grid key={editing?.metricId ?? "line"} book={loaded.book} mark={editing?.pick} onPick={pickCell} />}
        </>
      )}

      {stage === "sent" && sent && (
        <div className={CARD} data-testid="spreadsheet-sent" data-recorded={sent.recorded} role="status">
          <h2 className="text-lg font-semibold">Done. {sent.recorded === 1 ? "1 value" : `${sent.recorded} values`} recorded.</h2>
          <p>Next month, choose the new file here and we find the numbers again.</p>
          <ul className="flex flex-col gap-1 text-sm">
            {sent.results.filter((r) => !r.ok || r.outcome !== "recorded").map((r) => (
              <li key={keyOf(r)} className="[overflow-wrap:anywhere]">{nameOf(r.metricId)}, {periodText(r.period, metricOf(r.metricId)?.period ?? "month")}: {r.detail}</li>
            ))}
          </ul>
          {sourceId !== null && <Link href={`/sources/spreadsheet/${sourceId}`} className="inline-flex min-h-11 items-center self-start underline">See this spreadsheet</Link>}
        </div>
      )}
    </div>
  );
}
