// The picture on a Key number's card (GLOSSARY: Home, Target Range, Usual range, Rating, Scale, Step): a trend line over its usual range,
// bars for a Metric whose values add up, a half gauge for a percentage with a Target over its comparisons, or a Rating's Scale with its
// recent Steps (the Goal tile's look). Static HTML and SVG, no script sent; it draws only the numbers and words it is handed. Every
// drawing stands on the same bottom line, inside the card's padding.
import type { KeyNumber } from "@ziffr/core/home-key-numbers";
import { formatChange, formatValue, health } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { ScaleBar, TONE_FILL } from "@/components/scale-bar";
import { cn } from "@/lib/utils";
import { toneColour } from "@/views/chart-colours";

/** Where the line's parts stand, in percent of the box from its top left. */
function trendShape(values: number[], usual: KeyNumber["usual"]) {
  const all = [...values, ...(usual ? [usual.low, usual.high] : [])];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  // A usual range gets room above and below, so it reads as a band behind the line, not as an area under it.
  const room = usual ? 0.25 : 0.08;
  const pad = (hi - lo) * room || Math.abs(hi) * room || 1;
  lo -= pad;
  hi += pad;
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const points = values.map((v, i) => ({ x: values.length > 1 ? (i / (values.length - 1)) * 98.5 : 98.5, y: y(v) }));
  return { points, band: usual && { top: y(usual.high), bottom: y(usual.low) } };
}

/** The line, its usual range and the end dot, with the range in words beneath. */
function Line({ r }: { r: KeyNumber }) {
  const shape = trendShape(r.trend.map((p) => p.value), r.usual);
  const colour = toneColour(health(r, r.value));
  const end = shape.points[shape.points.length - 1];
  return (
    <div className="flex h-full flex-col gap-1.5">
      <div className="relative min-h-0 flex-1">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {shape.band && <rect data-usual="" x="0" width="100" y={shape.band.top} height={Math.max(0, shape.band.bottom - shape.band.top)} fill="color-mix(in oklab, var(--muted-foreground) 16%, transparent)" />}
          {r.trend.length > 1 && <polyline points={shape.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={colour} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${end.x}%`, top: `${end.y}%`, background: colour }} />
      </div>
      {r.usual && <p className="truncate text-[11px] leading-none text-muted-foreground max-sm:hidden">{r.usual.words}</p>}
    </div>
  );
}

/** One bar for each period, the newest in the colour of how it stands, with a dashed line at the Target. */
function Bars({ r }: { r: KeyNumber }) {
  const targets = [r.target_min, r.target_max].filter((v): v is number => v !== null);
  const values = r.trend.map((p) => p.value);
  const lo = Math.min(0, ...values);
  const span = Math.max(0, ...values, ...targets) * 1.08 - lo || 1;
  const at = (v: number) => ((v - lo) / span) * 100;
  return (
    <div className="relative flex h-full items-end gap-[3px]">
      {values.map((v, i) => (
        <span key={r.trend[i].period} className="min-w-0 flex-1 rounded-t-[3px]" style={{ height: `${Math.max(2, at(v))}%`, background: i === values.length - 1 ? toneColour(health(r, v)) : "color-mix(in oklab, var(--muted-foreground) 30%, transparent)" }} />
      ))}
      {targets.map((t) => <span key={t} className="absolute inset-x-0 border-t border-dashed border-muted-foreground" style={{ bottom: `${at(t)}%` }} />)}
    </div>
  );
}

/** A half circle filled up to the value with a tick at each Target bound, over the comparisons: the period before, a year before, the Target. */
function Gauge({ r, style }: { r: KeyNumber; style: NumberStyle }) {
  const value = r.value ?? 0;
  const targets = [r.target_min, r.target_max].filter((v): v is number => v !== null);
  const word = (v: number) => formatValue(r, v, style);
  const aim = r.target_max === null ? `≥ ${word(r.target_min!)}` : r.target_min === null ? `≤ ${word(r.target_max)}` : r.targetWords;
  const change = (v: number) => formatChange(v * 100, style);
  const compared = [
    // On a phone the change on the period before already stands under the figure.
    r.change !== null && r.previousWords ? { label: `vs ${r.previousWords}`, value: change(r.change), phone: false } : null,
    r.yearAgo ? { label: `vs ${r.yearAgo.words}`, value: change(r.yearAgo.change), phone: true } : null,
    targets.length ? { label: "Target", value: aim, phone: true } : null,
  ].filter((c) => c !== null);
  // The dial runs from nothing to a third past the larger of the value and the Target.
  const top = Math.max(value, ...targets) * 1.33 || 1;
  const share = (v: number) => Math.min(1, Math.max(0, v / top));
  const point = (v: number, radius: number) => ({ x: 50 - radius * Math.cos(Math.PI * share(v)), y: 50 - radius * Math.sin(Math.PI * share(v)) });
  const arc = "M 8 50 A 42 42 0 0 1 92 50";
  return (
    <div className="flex h-full flex-col gap-1.5">
    <svg viewBox="0 0 100 55" preserveAspectRatio="xMidYMax meet" className="min-h-0 w-full flex-1">
      <path d={arc} fill="none" stroke="color-mix(in oklab, var(--muted-foreground) 22%, transparent)" strokeWidth="9" strokeLinecap="round" />
      <path d={arc} fill="none" stroke={toneColour(health(r, value))} strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray={`${share(value) * 100} 100`} />
      {targets.map((t) => {
        const [from, to] = [point(t, 34), point(t, 50)];
        return <line key={t} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="var(--foreground)" strokeWidth="1.5" />;
      })}
    </svg>
    <dl className="flex justify-between gap-2 text-[11px] leading-tight">
      {compared.map((c) => (
        <div key={c.label} className={cn("min-w-0 last:text-right", !c.phone && "max-sm:hidden")}>
          <dt className="truncate text-muted-foreground">{c.label}</dt>
          <dd className="fig truncate text-xs font-semibold">{c.value}</dd>
        </div>
      ))}
    </dl>
    </div>
  );
}

/** The Scale with the current Step ringed, then one dot for each recent check-in. */
function Rating({ rating }: { rating: NonNullable<KeyNumber["rating"]> }) {
  return (
    <div className="flex h-full flex-col justify-end gap-2">
      <ScaleBar view={rating.view} current={rating.current} target={rating.target} />
      {rating.recent.length > 1 && (
        <div className="flex items-center gap-1 max-sm:hidden" role="img" aria-label={`Last ${rating.recent.length} check-ins: ${rating.recent.map((t) => t.label).join(", ")}`}>
          {rating.recent.map((t) => <span key={t.period} aria-hidden="true" className={`size-2 rounded-full ${TONE_FILL[t.tone]}`} />)}
        </div>
      )}
    </div>
  );
}

/** The card's picture; empty space without a value. The Goals by week card is its own (goal-weeks.tsx). */
export function KeyPicture({ r, style, className }: { r: KeyNumber; style: NumberStyle; className?: string }) {
  return (
    <div className={className} aria-hidden={r.card === "line" || r.card === "bars" ? true : undefined} data-card={r.card}>
      {r.rating ? <Rating rating={r.rating} /> : !r.trend.length ? null : r.card === "bars" ? <Bars r={r} /> : r.card === "gauge" ? <Gauge r={r} style={style} /> : <Line r={r} />}
    </div>
  );
}
