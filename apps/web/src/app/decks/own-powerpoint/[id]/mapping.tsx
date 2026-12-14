"use client";
// The mapping screen (spec 0118, ticket 7; GLOSSARY: Fill Spot, Period Rule): slide by slide, every number, date word and
// chart of the file with a Metric and a period to choose. Nothing is chosen for the person. Only types come from the core
// package; all text of the file is shown as text. The server checks every choice again.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FigurePreview, MappingPlace, MappingScreen, PeriodRule } from "@ziffr/ee-own-powerpoint";
import { defaultFormat, writeValue, type NumberFormat } from "@ziffr/core/pptx/places";
import { NUMBER_STYLES } from "@ziffr/core/number-style";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { shown, unwrap } from "@/lib/action-error";
import { figuresOf, keepSpots } from "../actions";

/** The value of a select for "not chosen" and for a stored Metric the person no longer sees. */
const LEAVE = "";
const KEEP = "keep";

const RULES: [PeriodRule, string][] = [
  ["chosen", "The chosen period"], ["before", "The period before it"], ["year-before", "The same period a year before"],
  ["change-before", "Change from the period before"], ["change-year-before", "Change from a year before"], ["target", "The target"],
];
const WORD_RULES = RULES.slice(0, 3);
const SCALES: [number, string][] = [[1, "As it is"], [1e3, "In thousands"], [1e6, "In millions"], [1e9, "In billions"], [1e12, "In trillions"]];

type Choice =
  | { holds: "number"; metric: string; rule: PeriodRule; change: "difference" | "percent"; format: NumberFormat | null }
  | { holds: "period"; rule: string }
  | { holds: "chart"; series: string[] };

const picked = (metric: number | null | undefined) => (metric === undefined ? LEAVE : metric === null ? KEEP : String(metric));
const sent = (value: string) => (value === KEEP ? null : Number(value));

function start(place: MappingPlace): Choice {
  if (place.holds === "number") {
    const s = place.spot;
    return { holds: "number", metric: s ? picked(s.metric) : LEAVE, rule: s?.rule ?? "chosen", change: s?.change ?? "percent", format: s?.format ?? null };
  }
  if (place.holds === "period") return { holds: "period", rule: place.spot?.rule ?? LEAVE };
  return { holds: "chart", series: place.series.map((x) => picked(place.spot?.series.find((y) => y.index === x.index)?.metric)) };
}

/** What is sent for one place; nothing for a place left as typed. */
function spotOf(place: MappingPlace, c: Choice): unknown {
  if (c.holds === "period") return c.rule === LEAVE ? null : { holds: c.holds, ref: place.ref, rule: c.rule };
  if (c.holds === "chart") {
    if (c.series.every((v) => v === LEAVE) || place.holds !== "chart") return null;
    return { holds: c.holds, ref: place.ref, series: place.series.flatMap((x, i) => (c.series[i] === LEAVE ? [] : [{ index: x.index, metric: sent(c.series[i]) }])) };
  }
  if (c.metric === LEAVE) return null;
  return {
    holds: c.holds, ref: place.ref, metric: sent(c.metric), rule: c.rule,
    ...(c.rule.startsWith("change-") ? { change: c.change } : {}),
    ...(c.format ? { format: c.format } : {}),
  };
}

type Metrics = MappingScreen["metrics"];

function MetricSelect({ id, label, value, metrics, onChange }: { id: string; label: string; value: string; metrics: Metrics; onChange: (v: string) => void }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={LEAVE}>Leave as typed</option>
        {value === KEEP && <option value={KEEP}>A Metric you cannot see (kept)</option>}
        {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </NativeSelect>
    </Field>
  );
}

/** `value` is the person's own latest figure; without one, `example` stands in and is called that. */
function Writing({ id, value, example, format, change }: { id: string; value: number | null | undefined; example: number; format: NumberFormat; change: (f: NumberFormat) => void }) {
  const known = typeof value === "number";
  return (
    <details className="col-span-full text-sm">
      <summary className="cursor-pointer text-muted-foreground">How it is written: <span className="tabular-nums text-foreground">{writeValue({ number: known ? value : example, format })}</span>{known ? "" : " (an example)"}</summary>
      <div className="mt-2 grid grid-cols-5 gap-3">
        <Field><FieldLabel htmlFor={`${id}-before`}>Before</FieldLabel><Input id={`${id}-before`} maxLength={20} value={format.before ?? ""} onChange={(e) => change({ ...format, before: e.target.value })} /></Field>
        <Field><FieldLabel htmlFor={`${id}-after`}>After</FieldLabel><Input id={`${id}-after`} maxLength={20} value={format.after ?? ""} onChange={(e) => change({ ...format, after: e.target.value })} /></Field>
        <Field><FieldLabel htmlFor={`${id}-decimals`}>Decimals</FieldLabel><Input id={`${id}-decimals`} type="number" min={0} max={20} value={format.decimals} onChange={(e) => change({ ...format, decimals: Math.min(20, Math.max(0, Math.trunc(Number(e.target.value)) || 0)) })} /></Field>
        <Field><FieldLabel htmlFor={`${id}-style`}>Separators</FieldLabel>
          <NativeSelect id={`${id}-style`} className="w-full" value={format.style} onChange={(e) => change({ ...format, style: e.target.value })}>
            {NUMBER_STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
          </NativeSelect>
        </Field>
        <Field><FieldLabel htmlFor={`${id}-scale`}>Counted</FieldLabel>
          <NativeSelect id={`${id}-scale`} className="w-full" value={String(format.scale ?? 1)} onChange={(e) => change({ ...format, scale: Number(e.target.value) })}>
            {SCALES.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
          </NativeSelect>
        </Field>
      </div>
    </details>
  );
}

/** What the number will be written from: the figure of the chosen rule, and the shape it takes unless corrected. */
function written(place: Extract<MappingPlace, { holds: "number" }>, choice: Extract<Choice, { holds: "number" }>, preview: FigurePreview | undefined) {
  const change = choice.rule.startsWith("change-") ? choice.change : undefined;
  const key = (change ? `${choice.rule}:${change}` : choice.rule) as keyof FigurePreview;
  return { value: preview?.[key], example: change === "percent" ? 4.2 : place.value, format: choice.format ?? defaultFormat(place.format, change) };
}

/** The sentence a place stands in, with the place itself marked, so that two in one sentence are told apart. */
function Sentence({ text, at, old }: { text: string; at: number; old: string }) {
  return (
    <p className="mb-3 [overflow-wrap:anywhere]">
      {text.slice(0, at)}<mark className="rounded-sm bg-primary/15 px-0.5 font-semibold text-foreground">{text.slice(at, at + old.length)}</mark>{text.slice(at + old.length)}
    </p>
  );
}

function Place({ id, place, choice, metrics, figures, set }: { id: string; place: MappingPlace; choice: Choice; metrics: Metrics; figures: Record<number, FigurePreview>; set: (c: Choice) => void }) {
  return (
    <li className="p-4">
      {place.holds === "chart" ? (
        <>
          <p className="font-medium [overflow-wrap:anywhere]">{place.title ?? place.name}</p>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{place.kind}. Series: {place.series.map((x, i) => x.name || `Series ${i + 1}`).join(", ")}</p>
          <p className="mb-3 text-sm text-muted-foreground">Choose a Metric for every series, or leave them all.</p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{place.name}{place.holds === "period" ? ", date word" : ""}</p>
          <Sentence text={place.context} at={place.at} old={place.ref.old} />
        </>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {choice.holds === "number" && place.holds === "number" && (
          <>
            <MetricSelect id={`${id}-metric`} label="Metric" value={choice.metric} metrics={metrics} onChange={(metric) => set({ ...choice, metric })} />
            {choice.metric !== LEAVE && (
              <>
                <Field>
                  <FieldLabel htmlFor={`${id}-rule`}>Which figure</FieldLabel>
                  <NativeSelect id={`${id}-rule`} className="w-full" value={choice.rule} onChange={(e) => set({ ...choice, rule: e.target.value as PeriodRule, format: null })}>
                    {RULES.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
                  </NativeSelect>
                </Field>
                {choice.rule.startsWith("change-") && (
                  <Field>
                    <FieldLabel htmlFor={`${id}-change`}>Change shown</FieldLabel>
                    <NativeSelect id={`${id}-change`} className="w-full" value={choice.change} onChange={(e) => set({ ...choice, change: e.target.value as "difference" | "percent", format: null })}>
                      <option value="percent">In percent</option>
                      <option value="difference">As a difference</option>
                    </NativeSelect>
                  </Field>
                )}
                <Writing id={id} {...written(place, choice, figures[Number(choice.metric)])} change={(format) => set({ ...choice, format })} />
              </>
            )}
          </>
        )}
        {choice.holds === "period" && (
          <Field>
            <FieldLabel htmlFor={`${id}-period`}>Follows the period</FieldLabel>
            <NativeSelect id={`${id}-period`} className="w-full" value={choice.rule} onChange={(e) => set({ ...choice, rule: e.target.value })}>
              <option value={LEAVE}>Leave as typed</option>
              {WORD_RULES.map(([v, words]) => <option key={v} value={v}>{words}</option>)}
            </NativeSelect>
          </Field>
        )}
        {choice.holds === "chart" && place.holds === "chart" && place.series.map((s, i) => (
          <MetricSelect key={s.index} id={`${id}-series-${i}`} label={s.name || `Series ${i + 1}`} value={choice.series[i]} metrics={metrics}
            onChange={(v) => set({ ...choice, series: choice.series.map((old, j) => (j === i ? v : old)) })} />
        ))}
      </div>
    </li>
  );
}

export function Mapping({ id, screen }: { id: string; screen: MappingScreen }) {
  const [choices, setChoices] = useState(() => screen.slides.map((s) => s.places.map(start)));
  const [status, setStatus] = useState({ words: "", bad: false });
  const [pending, run] = useTransition();
  const router = useRouter();
  const [figures, setFigures] = useState<Record<number, FigurePreview>>({});
  // The figures of each Metric chosen for a number are asked for once, to show how they will be written.
  const missing = [...new Set(choices.flat().flatMap((c) => (c.holds === "number" && Number(c.metric) && !figures[Number(c.metric)] ? [Number(c.metric)] : [])))].slice(0, 100).join();
  useEffect(() => {
    if (!missing) return;
    const ids = missing.split(",").map(Number);
    void figuresOf(ids).then((answer) => {
      // A preview that cannot be had leaves the example; an id without an answer is not asked for again.
      let got: Record<number, FigurePreview> = {};
      try { got = unwrap(answer); } catch {}
      setFigures((all) => ({ ...all, ...Object.fromEntries(ids.map((i) => [i, got[i] ?? {}])) }));
    });
  }, [missing]);
  const set = (slide: number, place: number, c: Choice) => {
    setStatus({ words: "", bad: false });
    setChoices((all) => all.map((s, i) => (i === slide ? s.map((old, j) => (j === place ? c : old)) : s)));
  };
  const save = (check: boolean) => run(async () => {
    const spots = screen.slides.flatMap((s, i) => s.places.flatMap((p, j) => spotOf(p, choices[i][j]) ?? []));
    try {
      unwrap(await keepSpots(id, spots, screen.version));
      setStatus({ words: "Saved.", bad: false });
      if (check) router.push(`/decks/own-powerpoint/${encodeURIComponent(id)}/check`);
    } catch (e) {
      setStatus({ words: shown(e), bad: true });
    }
  });

  if (!screen.slides.some((s) => s.places.length || s.left.length)) return <p>Ziffr found nothing to fill in this file.</p>;
  return (
    <div className="max-w-4xl">
      {screen.slides.map((s, i) => (s.places.length || s.left.length) ? (
        <section key={s.slide} className="mb-6">
          <h2 className="mb-2 text-lg [overflow-wrap:anywhere]">Slide {s.slide}{s.title ? `: ${s.title}` : ""}</h2>
          {s.places.length > 0 && (
            <ul className="stock divide-y rounded-[var(--radius-card)]">
              {s.places.map((p, j) => <Place key={j} id={`p${i}-${j}`} place={p} choice={choices[i][j]} metrics={screen.metrics} figures={figures} set={(c) => set(i, j, c)} />)}
            </ul>
          )}
          {s.left.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Stays as it is: {s.left.length}</summary>
              <ul className="mt-1 list-disc pl-5">
                {s.left.map((l, j) => <li key={j} className="[overflow-wrap:anywhere]">{[l.name, l.old].filter(Boolean).join(", ")}{l.name || l.old ? ". " : ""}{l.words}</li>)}
              </ul>
            </details>
          )}
        </section>
      ) : null)}
      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-background py-3">
        <Button onClick={() => save(true)} disabled={pending}>Save and check</Button>
        <Button variant="outline" onClick={() => save(false)} disabled={pending}>Save</Button>
        <p role="status" className={status.bad ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{status.words}</p>
      </div>
    </div>
  );
}
