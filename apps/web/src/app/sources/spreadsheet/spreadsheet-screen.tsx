"use client";
// Numbers where they are (spec 0147; GLOSSARY: Spreadsheet Source, Place in a file): drop a file, show once where each
// number is, check the values and send them. The file is read here in the browser and never sent. Only confirmed values,
// their periods and the labels of confirmed Places leave; the core checks who may send what.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, FileSpreadsheet } from "lucide-react";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { CellAddress, NamePairing, Place, PlaceSettings, ReadingContext, ReadRefusal, Workbook } from "@ziffr/core/spreadsheet-source";
import type { Book } from "@ziffr/core/spreadsheet-reading-file";
import type { SpreadsheetRecordResult } from "@ziffr/core/spreadsheet-sources";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readingContextAction, savePlacesAction, sendValuesAction } from "./actions";
import { CheckStage } from "./check-stage";
import { Grid } from "./grid";
import { cellAt, guessActuals, guessReading, PLAIN_SETTINGS } from "./guess";
import { openInWorker } from "./open-in-worker";
import { PlaceEditor, type PlansChoice } from "./place-editor";
import { CARD, DRAFT_ID, periodText, periodWord, type ScreenMetric } from "./shared";
import { Stepper, useBackStep } from "./steps";

/** One of the person's own Spreadsheet Sources, with what reading it needs. */
export type KnownSource = { id: number; places: Place[]; names: NamePairing[]; context: ReadingContext };

type Tools = typeof import("@ziffr/core/spreadsheet-reading") & { cellName: (row: number, col: number) => string };
type Loaded = { tools: Tools; books: Workbook[]; book: Book; today: string; fileName: string };
type Question = { name: string; at: CellAddress; ids: number[] };
type Editing = { metricId: number; pick?: CellAddress; override: Partial<PlaceSettings> };
type Target = "value" | "dateCell";

/** A Metric that New metric has not saved yet (`id` is DRAFT_ID), and how to save it, leave, or add the file later. */
export type DraftMetric = {
  create: () => Promise<{ id: number; slug: string } | { error: string }>;
  leave: () => void;
  later: () => void;
  google?: () => void;
  /** Shown above the steps: which Metric this is about. */
  heading: React.ReactNode;
  /** Where First Steps goes on to; without it the last screen leads to the Metric. */
  next?: string;
};

/** Where the name of the file last read into a Source is remembered, in this browser only: it is never sent. */
export const fileNameKey = (sourceId: number) => `ziffr:spreadsheet-file:${sourceId}`;

const LINE_WORDS = /^(actual|actuals|plan|forecast|budget)$/i;

/** A line of the sheet that says which columns are actual figures: its first such cell. */
function flagLineOf(loaded: Loaded, tab: string): CellAddress | null {
  const sheet = loaded.book.sheets.find((s) => s.name === tab);
  for (const [r, cells] of sheet ? [...sheet.rows].sort(([a], [b]) => a - b) : []) {
    const marked = [...cells].filter(([, c]) => c.t === "s" && LINE_WORDS.test(c.s?.trim() ?? "")).sort(([a], [b]) => a - b);
    if (marked.length >= 2 && marked.some(([, c]) => /^actual/i.test(c.s!.trim()))) return { tab, cell: loaded.tools.cellName(r, marked[0][0]) };
  }
  return null;
}

/** The question which months to take, when the line holds months that are not over or the sheet marks Actual and Plan. */
function plansFor(loaded: Loaded, metric: ScreenMetric, at: CellAddress, settings: PlaceSettings): PlansChoice | null {
  const reader = loaded.tools.spreadsheetReader;
  const open: PlaceSettings = { ...settings, actuals: { kind: "up_to_last_completed" } };
  const over = reader.placeAt(loaded.books[0], metric, at, open, loaded.today);
  const all = reader.placeAt(loaded.books[0], metric, at, open, "2100-01-01");
  const done = over.ok ? over.preview : [];
  const last = done.at(-1)?.period ?? "";
  const later = all.ok ? all.preview.find((v) => v.period > last) : undefined;
  const flagLine = flagLineOf(loaded, at.tab);
  const headings = !flagLine && guessActuals(loaded.book.sheets.find((s) => s.name === at.tab)).kind === "header_words";
  if (!later && !flagLine && !headings) return null;
  return {
    today: new Date(`${loaded.today}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
    last: last ? periodText(last, settings.periodLength) : null,
    leftOut: later ? periodText(later.period, settings.periodLength) : null,
    flagLine, headings,
  };
}

/** Which of the seldom needed settings this file calls for. */
function needsFor(loaded: Loaded, shown: { at: CellAddress; settings: PlaceSettings; result: { ok: boolean; reason?: string } }) {
  const sheet = loaded.book.sheets.find((s) => s.name === shown.at.tab);
  const cells = sheet ? [...sheet.rows.values()].flatMap((r) => [...r.values()]) : [];
  const text = (c: (typeof cells)[number]) => (c.t === "s" ? (c.s?.trim() ?? "") : "");
  return {
    text: !!shown.settings.numberStyle || cells.some((c) => /^[-+−(]?\s*[€$£]?\s*\d{1,3}([.,’' ]\d{3})*([.,]\d+)?\s*[€$£%)]?$/.test(text(c))),
    year: !!shown.settings.year || (!shown.result.ok && shown.result.reason === "period_missing"),
    business: !!shown.settings.fiscalYear || cells.some((c) => /^FY\s?\d{2}/i.test(text(c))),
    percent: !!cellAt(loaded.book, shown.at)?.z?.includes("%"),
  };
}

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

/** The whole flow for a dropped file. With one Metric it goes step by step for that Metric; `draft` is New metric, which
 * saves nothing before the last button; `slug` is the one Metric's page. */
export function SpreadsheetScreen({ metrics, sources: allSources, fixedSourceId, numberStyle, draft, slug }: { metrics: ScreenMetric[]; sources: KnownSource[]; fixedSourceId?: number; numberStyle: NumberStyle; draft?: DraftMetric; slug?: string }) {
  const single = metrics.length === 1 ? metrics[0] : null;
  // For one Metric only the Sources that know where it is count, and only its Place in them.
  const sources = single ? allSources.map((s) => ({ ...s, places: s.places.filter((p) => p.metricId === single.id) })).filter((s) => s.places.length > 0) : allSources;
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
  const [target, setTarget] = useState<Target>("value");
  const [stage, setStage] = useState<"map" | "check" | "sent">("map");
  const [ticked, setTicked] = useState<string[]>([]);
  const [notKnown, setNotKnown] = useState(false);
  const [sent, setSent] = useState<{ recorded: number; results: SpreadsheetRecordResult[] } | null>(null);
  const [over, setOver] = useState(false);
  const [created, setCreated] = useState<{ id: number; slug: string } | null>(null);
  const [last, setLast] = useState<{ value: number; first: string; to: string; shape: Place["shape"] } | null>(null);
  const createdRef = useRef<{ id: number; slug: string } | null>(null);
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
      open({ tools, books, book: grid, today, fileName: files[0].name });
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
    const check = (tries.length > 0 || (next.length > 0 && missing.length === 0 && !known && suggestions.length === 0)) && asked.length === 0;
    // One Metric: what we found is shown at once.
    const found = !check && single ? suggestions.find((s) => s.metricId === single.id)?.at : undefined;
    setEditing(found && single ? { metricId: single.id, pick: found, override: {} } : null);
    setActuals(null);
    setTarget("value");
    setTicked([]);
    setSent(null);
    setNotKnown(!!fixedSourceId && tries.length === 0);
    setStage(check ? "check" : "map");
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
    } catch (thrown) {
      // A redirect is how an action says it is done; Next.js needs it to pass through.
      if ((thrown as { digest?: string }).digest?.startsWith("NEXT_")) throw thrown;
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
    if (single) setStage("check");
    // New metric saves nothing before its last button.
    if (draft) return;
    void save([place], newNames)
      .then(async (id) => {
        if (id === null) {
          if (single) setStage("map");
          return setPlaces((all) => (before ? [...without(all), before] : without(all)));
        }
        await freshContext(id);
      })
      .catch(() => setError("That did not work. Check your connection and try again."));
  }

  function pickCell(at: CellAddress) {
    if (!loaded) return;
    if (target === "dateCell") {
      change({ dateRule: { kind: "cell", cell: at } });
      setTarget("value");
      return;
    }
    setEditing((e) => (e ? { ...e, pick: at } : single ? { metricId: single.id, pick: at, override: {} } : e));
  }

  /** The person's actuals rule counts for every Place of this file. */
  function chooseActuals(rule: PlaceSettings["actuals"]) {
    setActuals(rule);
    setPlaces((all) => all.map((p) => ({ ...p, settings: { ...p.settings, actuals: rule } })));
    setDirty(places.map((p) => p.metricId));
    setEditing((e) => (e ? { ...e, override: { ...e.override, actuals: rule } } : e));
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

  /** New metric's last button: the Metric, then where its number is, then the values. What succeeded is kept, so that
   * pressing again makes nothing twice. */
  async function saveDraft(values: Parameters<typeof sendValuesAction>[1], extra: Parameters<typeof sendValuesAction>[2], make: DraftMetric["create"]) {
    if (!createdRef.current) {
      const made = await make();
      if ("error" in made) return setError(made.error);
      createdRef.current = made;
      setCreated(made);
    }
    const { id } = createdRef.current;
    const own = <T extends { metricId: number }>(v: T): T => (v.metricId === DRAFT_ID ? { ...v, metricId: id } : v);
    const kept = await savePlacesAction(savedId.current, places.map(own), newNames.map(own));
    if ("error" in kept) return setError(kept.error);
    savedId.current = kept.id;
    setSourceId(kept.id);
    const result = await sendValuesAction(kept.id, values.map(own), extra.map(own));
    if ("error" in result) return setError(result.error);
    if (!result.ok) return setError(result.detail);
    done(kept.id, result);
  }

  function done(id: number, result: { recorded: number; results: SpreadsheetRecordResult[] }) {
    try {
      localStorage.setItem(fileNameKey(id), loaded?.fileName ?? "");
    } catch { /* A browser that keeps nothing shows no file name. */ }
    const newest = [...(reading?.values ?? [])].sort((a, b) => a.period.localeCompare(b.period)).at(-1);
    const oldest = [...(reading?.values ?? [])].sort((a, b) => a.period.localeCompare(b.period))[0];
    setLast(newest ? { value: newest.value, first: oldest.period, to: newest.period, shape: places[0]?.shape ?? "across" } : null);
    setSent(result);
    setStage("sent");
  }

  function send() {
    if (!loaded || !reading) return;
    const out = loaded.tools.spreadsheetReader.outgoing({ recognised: true, values: reading.values, held: reading.held }, reading.source);
    void run(async () => {
      if (draft) return saveDraft(out.values, reading.extra, draft.create);
      await saved.current;
      const id = dirty.length || newNames.length || savedId.current === null ? await save([], newNames) : savedId.current;
      if (id === null) return;
      const result = await sendValuesAction(id, out.values, reading.extra);
      if ("error" in result) return setError(result.error);
      if (!result.ok) return setError(result.detail);
      done(id, result);
    });
  }

  /** Back to choosing the file: nothing of this one is kept. */
  function restart() {
    setLoaded(null);
    setEditing(null);
    setTarget("value");
    setRefusal(null);
    setError(null);
    setStage("map");
  }

  /** Back to showing where the number is. */
  function showAgain(metricId?: number) {
    setTarget("value");
    setStage("map");
    const id = metricId ?? single?.id;
    const place = places.find((p) => p.metricId === id);
    setEditing(id === undefined || (metricId === undefined && !place) ? null : { metricId: id, override: place?.settings ?? {} });
  }

  /** Back to the place as it was confirmed, or as we found it. */
  function backToMap() {
    setStage("map");
    const found = single ? drafts.get(single.id) : undefined;
    setEditing(single && found ? { metricId: single.id, pick: found, override: places.find((p) => p.metricId === single.id)?.settings ?? {} } : null);
  }

  const leave = () => (createdRef.current ? window.location.assign(`/metrics/${createdRef.current.slug}`) : draft?.leave());
  // New metric's form is one step of history below these.
  const base = draft ? 1 : 0;
  const own = !loaded ? 0 : stage === "check" ? 2 : 1;
  useBackStep(stage === "sent" ? 0 : base + own, (to) => {
    if (to < base) leave();
    else if (to === base) restart();
    else backToMap();
  });

  const at = shownPlace?.at;
  const plans = loaded && metric && shownPlace?.result.ok ? plansFor(loaded, metric, shownPlace.at, shownPlace.settings) : null;
  const usedPage = slug ?? created?.slug;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {stage !== "sent" && draft?.heading}
      {stage !== "sent" && metrics.length > 0 && <Stepper at={!loaded ? 1 : stage === "check" ? 3 : 2} />}
      {metrics.length === 0 && <p>There is no number you can send values for yet. <Link href="/metrics" className="inline-flex min-h-11 items-center underline">Go to Metrics</Link></p>}
      {/* The input stays on the page, so that a file chosen before the page is ready is not lost. */}
      <input ref={input} type="file" multiple tabIndex={-1} aria-hidden className="sr-only" data-testid="spreadsheet-file" accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void drop(files); }} />
      {!loaded && metrics.length > 0 && (
        <>
          <div
            className={cn("flex min-w-0 flex-col items-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed border-border bg-card px-4 py-10 text-center", over && "border-foreground bg-muted")}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); void drop([...e.dataTransfer.files]); }}
          >
            <FileSpreadsheet aria-hidden className="size-8 text-muted-foreground" />
            <p className="font-medium">Drop your spreadsheet here</p>
            <p className="text-sm text-muted-foreground">or</p>
            <Button type="button" className="h-11" disabled={busy} onClick={() => input.current?.click()}>Choose a file</Button>
            <p className="text-sm text-muted-foreground">Excel, CSV or OpenDocument. The file stays on your computer; only the values you confirm are sent.</p>
            {busy && <p role="status">Working…</p>}
            {refusal && <p role="alert" className="text-destructive" data-testid="spreadsheet-refusal" data-code={refusal}>{REFUSALS[refusal]}</p>}
          </div>
          {(draft || slug) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {draft ? <Button type="button" variant="outline" className="h-11" onClick={leave}>Back</Button> : <Link href={`/metrics/${slug}`} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>Back</Link>}
              {draft && <button type="button" className="min-h-11 text-sm underline" onClick={draft.later}>No file yet? Save the metric and add the file later</button>}
              {draft?.google && <button type="button" className="min-h-11 text-sm underline" onClick={draft.google}>Use a live Google Sheet instead</button>}
            </div>
          )}
        </>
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

      {loaded && stage === "map" && !single && (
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

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" className={PHONE_BUTTON} data-testid="spreadsheet-check" disabled={busy || places.length === 0} onClick={() => { setEditing(null); setStage("check"); }}>Check the values</Button>
          </div>
        </>
      )}

      {loaded && stage === "map" && single && !editing?.pick && (
        <div className={CARD}>
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{drafts.has(single.id) || editing ? `Show us “${single.name}” in your file.` : `We couldn't find “${single.name}” in your file.`}</h2>
          <p className="text-sm"><strong>Click the cell that holds the newest value.</strong> The tabs of your file are under the table.</p>
        </div>
      )}

      {loaded && stage === "map" && (single || editing) && <Grid key={`${editing?.metricId ?? "one"}|${loaded.fileName}`} book={loaded.book} mark={at ?? editing?.pick} onPick={pickCell} fileName={loaded.fileName} />}

      {loaded && stage === "map" && editing && metric && editing.pick && (
        <PlaceEditor
          metric={metric} at={at ?? editing.pick} shown={shownPlace} numberStyle={numberStyle} plans={plans} needs={needsFor(loaded, shownPlace!)} target={target}
          onChange={change} onActuals={chooseActuals} onDateCell={() => setTarget("dateCell")} onSave={savePlace}
          onBack={() => { setTarget("value"); if (single) restart(); else setEditing(null); }}
          onRepick={() => { setTarget("value"); setEditing({ metricId: editing.metricId, override: {} }); }}
        />
      )}

      {loaded && stage === "check" && reading && (
        <CheckStage
          values={reading.values} held={reading.held} places={places} metrics={metrics} previous={context.previous} numberStyle={numberStyle} draft={!!draft} fileName={loaded.fileName}
          ticked={ticked} onTicked={setTicked} busy={busy} onFix={showAgain} onSend={send} onBack={backToMap} onRepick={single ? () => showAgain() : undefined}
        />
      )}
      {created && stage !== "sent" && error && <p className="text-sm">The Metric is saved, but its values are not yet. Press the button again: nothing is made twice. <Link href={`/metrics/${created.slug}`} className="underline">Open it without values</Link></p>}

      {loaded && stage !== "sent" && (
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{loaded.fileName} · <button type="button" className="min-h-11 underline" onClick={restart}>Use a different file</button></p>
      )}
      {loaded && stage === "map" && single && !editing?.pick && <Button type="button" variant="outline" className="h-11 self-start" onClick={restart}>Back</Button>}

      {stage === "sent" && sent && (() => {
        const one = single;
        const length = one?.period ?? "month";
        const span = !last ? "" : last.first === last.to ? periodText(last.to, length) : `${periodText(last.first, length)} to ${periodText(last.to, length)}`;
        return (
          <div className={cn(CARD, "items-center py-8 text-center")} data-testid="spreadsheet-sent" data-recorded={sent.recorded} role="status">
            <span className="flex size-12 items-center justify-center rounded-full bg-emerald-600 text-white"><Check aria-hidden /></span>
            <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{one ? `Saved. ${one.name} is in your metrics.` : "Saved."}</h2>
            <p>{sent.recorded === 1 ? "1 value" : `${sent.recorded} values`} recorded{one && span ? `: ${span}` : ""}.{last && one ? <> Latest: <strong>{formatValue(one, last.value, numberStyle)}</strong>.</> : null}</p>
            <p className="text-sm"><strong>Next {one ? periodWord(one.period) : "time"}:</strong> {one ? `open ${one.name} and drop the new file. Ziffr finds the ${last?.shape === "single" ? "cell" : last?.shape === "down" ? "column" : "row"} again by itself.` : "choose the new file here and Ziffr finds the numbers again."}</p>
            <ul className="flex flex-col gap-1 text-sm">
              {sent.results.filter((r) => !r.ok || r.outcome !== "recorded").map((r) => (
                <li key={keyOf(r)} className="[overflow-wrap:anywhere]">{nameOf(r.metricId)}, {periodText(r.period, metricOf(r.metricId)?.period ?? "month")}: {r.detail}</li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-center gap-2">
              {draft?.next ? <Button type="button" className="h-11" onClick={() => window.location.assign(draft.next!)}>Go on</Button> : <>
              {one && usedPage && <Link href={`/metrics/${usedPage}`} className={cn(buttonVariants(), "h-11")}>Open {one.name}</Link>}
              {one ? <Link href="/metrics" className={cn(buttonVariants({ variant: "outline" }), "h-11")}>All metrics</Link> : sourceId !== null && <Link href={`/sources/spreadsheet/${sourceId}`} className="inline-flex min-h-11 items-center underline">See this spreadsheet</Link>}
              </>}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
