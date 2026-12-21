// The picture on a Key number's card (GLOSSARY: Home, Target Range, Rating, Scale, Step): a trend line over the target band, bars for a
// Metric whose values add up, a half gauge for a percentage with a Target, or a Rating's Scale with its recent Steps (the Goal tile's
// look). Static HTML and SVG, no script sent; it draws only the numbers and words it is handed.
import type { KeyNumber } from "@ziffr/core/home-key-numbers";
import { health } from "@ziffr/core/format";
import { ScaleBar, TONE_FILL } from "@/components/scale-bar";
import { toneColour } from "@/views/chart-colours";

/** Where the line's parts stand, in percent of the box from its top left. */
function trendShape(values: number[], min: number | null, max: number | null) {
  const all = [...values, ...[min, max].filter((v): v is number => v !== null)];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  const pad = (hi - lo) * 0.14 || Math.abs(hi) * 0.14 || 1;
  lo -= pad;
  hi += pad;
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const points = values.map((v, i) => ({ x: values.length > 1 ? 2 + (i / (values.length - 1)) * 95 : 97, y: y(v) }));
  // A target open to one side reaches the edge of the box on that side.
  const band = min === null && max === null ? null : { top: max === null ? 0 : y(max), bottom: min === null ? 100 : y(min) };
  return { points, band };
}

/** The line, the target band and the end dot. */
function Line({ r }: { r: KeyNumber }) {
  const shape = trendShape(r.trend.map((p) => p.value), r.target_min, r.target_max);
  const colour = toneColour(health(r, r.value));
  const end = shape.points[shape.points.length - 1];
  return (
    <div className="relative h-full w-full">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {shape.band && <rect x="0" width="100" y={shape.band.top} height={Math.max(0, shape.band.bottom - shape.band.top)} fill="var(--target-band)" />}
        {r.trend.length > 1 && <polyline points={shape.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={colour} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
      <span className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${end.x}%`, top: `${end.y}%`, background: colour }} />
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
    <div className="relative flex h-full items-end gap-[3px] px-3 sm:px-5">
      {values.map((v, i) => (
        <span key={r.trend[i].period} className="min-w-0 flex-1 rounded-t-[3px]" style={{ height: `${Math.max(2, at(v))}%`, background: i === values.length - 1 ? toneColour(health(r, v)) : "color-mix(in oklab, var(--muted-foreground) 30%, transparent)" }} />
      ))}
      {targets.map((t) => <span key={t} className="absolute inset-x-3 border-t border-dashed border-muted-foreground sm:inset-x-5" style={{ bottom: `${at(t)}%` }} />)}
    </div>
  );
}

/** A half circle filled up to the value, with a tick at each Target bound. */
function Gauge({ r }: { r: KeyNumber }) {
  const value = r.value ?? 0;
  const targets = [r.target_min, r.target_max].filter((v): v is number => v !== null);
  // The dial runs from nothing to a third past the larger of the value and the Target.
  const top = Math.max(value, ...targets) * 1.33 || 1;
  const share = (v: number) => Math.min(1, Math.max(0, v / top));
  const point = (v: number, radius: number) => ({ x: 50 - radius * Math.cos(Math.PI * share(v)), y: 50 - radius * Math.sin(Math.PI * share(v)) });
  const arc = "M 8 50 A 42 42 0 0 1 92 50";
  return (
    <svg viewBox="0 0 100 54" className="h-full w-full pb-2 sm:pb-4">
      <path d={arc} fill="none" stroke="color-mix(in oklab, var(--muted-foreground) 22%, transparent)" strokeWidth="9" strokeLinecap="round" />
      <path d={arc} fill="none" stroke={toneColour(health(r, value))} strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray={`${share(value) * 100} 100`} />
      {targets.map((t) => {
        const [from, to] = [point(t, 34), point(t, 50)];
        return <line key={t} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="var(--foreground)" strokeWidth="1.5" />;
      })}
    </svg>
  );
}

/** The Scale with the current Step ringed, then one dot for each recent check-in. */
function Rating({ rating }: { rating: NonNullable<KeyNumber["rating"]> }) {
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-3 sm:px-5">
      <ScaleBar view={rating.view} current={rating.current} target={rating.target} />
      {rating.recent.length > 1 && (
        <div className="flex items-center gap-1 max-sm:hidden" role="img" aria-label={`Last ${rating.recent.length} check-ins: ${rating.recent.map((t) => t.label).join(", ")}`}>
          {rating.recent.map((t) => <span key={t.period} aria-hidden="true" className={`size-2 rounded-full ${TONE_FILL[t.tone]}`} />)}
        </div>
      )}
    </div>
  );
}

/** The card's picture; empty space without a value. */
export function KeyPicture({ r, className }: { r: KeyNumber; className?: string }) {
  return (
    <div className={className} aria-hidden={r.rating ? undefined : true} data-card={r.card}>
      {r.rating ? <Rating rating={r.rating} /> : !r.trend.length ? null : r.card === "bars" ? <Bars r={r} /> : r.card === "gauge" ? <Gauge r={r} /> : <Line r={r} />}
    </div>
  );
}
