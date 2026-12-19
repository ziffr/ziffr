"use client";
// The cumulative mark of a View Design (GLOSSARY: View Design, Fiscal Year, Target Series, Projection), the View
// "Against target": the running total of a Metric that adds up, or else its latest value beside its target, with the
// Projections as expected. What it draws (the sums, where each period sits, the gap to the target and every word) is
// worked out by the core in running-total.ts; this file turns it into SVG, from Theme tokens, to the pixels of the card
// it is in, so the type is the widget's own size at any card size, and a widget, a Snapshot, a View Link and a deck's
// picture show the same numbers. Colour only ever means on or off the target, and the words say it too. A wide card
// writes each line's name, value and standing at its end; a narrow one gives the whole width to the lines, with fewer
// period names, and says the values in one line below. It reaches no
// Metric outside the widget's own.
import { format } from "date-fns";
import { formatValue, longUnit, tickUnit } from "@ziffr/core/format";
import { againstTarget } from "@ziffr/core/running-total";
import { ApprovalMark } from "./approval-mark";
import type { DesignValues } from "./design-view";
import { toneColour } from "./chart-colours";
import { useBoxSize } from "./use-box-size";
import { useWidgetScale } from "./widget-scale";

type Tag = { key: string; y: number; lines: string[]; color: string };

/** The Metric against its target: added up through the year, or its latest value, with the lines over time. */
export function CumulativeMark({ v }: { v: DesignValues }) {
  const { m, data } = v;
  const today = data.today ?? format(new Date(), "yyyy-MM-dd");
  // Projections come with the Widget's data, so whoever gets no data for a Metric gets none of them either.
  const model = againstTarget({ metric: m, points: data.series[m.slug] ?? [], targets: data.targets[m.id], projections: data.projections?.[m.id], soFar: data.soFar?.[m.id], yearStart: data.yearStart, today, style: data.numberStyle, plan: v.flags.showTarget, rate: true });
  const { head } = model;
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      {head && (
        <div className="flex flex-wrap items-baseline gap-x-[0.6em] gap-y-0.5">
          <span className="fig text-[length:clamp(var(--text-2xl),10cqw,calc(4rem*var(--widget-scale,1)))] leading-none font-semibold tracking-[-0.03em]">{head.value}</span>
          {head.period && <ApprovalMark data={data} metricId={m.id} period={head.period} />}
          <span className="widget-text-xs text-muted-foreground">{[head.when, head.target, head.standing].filter(Boolean).join(" · ")}</span>
        </div>
      )}
      {model.expected && <p className="widget-text-xs mt-0.5">{model.expected}</p>}
      <CumulativeChart v={v} model={model} />
    </div>
  );
}

function CumulativeChart({ v, model }: { v: DesignValues; model: ReturnType<typeof againstTarget> }) {
  const { m, data } = v;
  const scale = useWidgetScale();
  const [whole, all] = useBoxSize<HTMLDivElement>();
  const [box, size] = useBoxSize<HTMLDivElement>();
  // Until the box is measured (the first render on the server, a drawing made without a screen) a nominal size is drawn.
  const measured = size.w > 0 && size.h > 0;
  const W = measured ? size.w : 420;
  const H = measured ? size.h : 230;
  const fs = 10 * scale;
  const line = fs * 1.2;
  const detail = W / scale >= 430 ? "full" : "narrow";
  const all_ = [...model.lines.flatMap((l) => l.points.map((p) => p.total)), ...(model.rate?.band.flatMap((b) => [b.lo, b.hi]) ?? [])];
  const bottom = Math.min(0, ...all_);
  // A running total starts its scale at 1 at least; a latest value (a rate of 0.4, say) is drawn to its own height.
  const highest = Math.max(...all_, ...(model.head ? [] : [1]));
  const top = highest > bottom ? highest : bottom + 1;
  const ticksAt = [0, 0.5, 1].map((f) => bottom + (top - bottom) * f);
  const axis = Math.max(...ticksAt.map((n) => formatValue(tickUnit(m), n, data.numberStyle).length)) * 0.62 * fs * 0.9 + 8;
  const L = axis;
  const R = detail === "full" ? Math.min(W * 0.34, 150 * scale) : 8;
  const T = fs + 2;
  const B = fs * 2.4;
  const x = (at: number) => L + (model.slots > 1 ? (at / (model.slots - 1)) * (W - L - R) : 0);
  const y = (n: number) => H - B - ((n - bottom) / (top - bottom)) * (H - B - T);
  const tone = toneColour(model.status === "off" ? "bad" : model.status === "on" ? "good" : "neutral");
  // Beside a dashed line of Projections the target is dotted, so the two are not read as each other.
  const targetDash = model.lines.some((l) => l.key === "expected") ? "2 3" : "5 3";
  const stroke: Record<string, { color: string; width: number; dash?: string; opacity?: number }> = {
    now: { color: tone, width: 2.4 },
    plan: { color: "var(--foreground)", width: 1.4, dash: targetDash },
    low: { color: "var(--foreground)", width: 1.4, dash: targetDash },
    expected: { color: "var(--chart-1)", width: 1.8, dash: "8 4" },
    last: { color: "var(--muted-foreground)", width: 1.4, opacity: 0.7 },
    // "At this rate" is neutral: colour only ever means on or off target, and the sentence says the rest.
    rate: { color: "var(--chart-1)", width: 1.8, dash: "1 4" },
  };
  // The labels at the line ends, pushed apart so that none is written over another and kept inside the chart.
  const spread = (tags: Tag[]): Tag[] => {
    const sorted = [...tags].sort((a, b) => a.y - b.y);
    let floor = T;
    for (const t of sorted) {
      t.y = Math.max(t.y, floor);
      floor = t.y + t.lines.length * line + 2;
    }
    const over = floor - (H - B);
    if (over > 0) for (const t of sorted) t.y = Math.max(T, t.y - over);
    return sorted;
  };
  const tags = detail === "narrow" ? [] : spread(model.lines.filter((l) => l.key !== "low").map((l) => ({ key: l.key, y: y(l.points.at(-1)!.total) - 3, color: stroke[l.key].color, lines: [`${l.name} ${l.end}`, ...(l.words ? l.words.split(", ") : [])] })));
  // A narrow card says the values in one line under the chart instead of at the line ends.
  const said = model.lines.filter((l) => l.key !== "low").map((l) => `${l.name} ${l.end}`).join(" · ");
  const tall = all.h === 0 || all.h / scale >= 170;
  return (
    <div ref={whole} className="flex min-h-0 w-full flex-1 flex-col">
      {longUnit(m) && <p className="widget-text-xs text-muted-foreground" data-axis-unit>{longUnit(m)}</p>}
      <div ref={box} className="relative min-h-[5rem] w-full flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" role="img" aria-label={model.alt}>
          {ticksAt.map((n) => (
            <g key={n}>
              <line x1={L} x2={W - R} y1={y(n)} y2={y(n)} stroke="var(--border)" strokeWidth={0.8} />
              <text x={L - 4} y={y(n) + 3} textAnchor="end" fontSize={fs * 0.9} fill="var(--muted-foreground)" fontFamily="var(--font-mono)">{formatValue(tickUnit(m), n, data.numberStyle)}</text>
            </g>
          ))}
          {model.ticks.filter((t, i, all) => detail !== "narrow" || i % Math.ceil(all.length / 4) === 0).map((t) => <text key={t.at} x={x(t.at)} y={H - fs * 0.7} textAnchor={t.at === 0 ? "start" : "middle"} fontSize={fs * 0.9} fill="var(--muted-foreground)">{t.label}</text>)}
          {model.rate && (
            <polygon data-rate-band points={[...model.rate.band.map((b) => `${x(b.at)},${y(b.hi)}`), ...[...model.rate.band].reverse().map((b) => `${x(b.at)},${y(b.lo)}`)].join(" ")} fill="var(--chart-1)" fillOpacity={0.14} stroke="none" />
          )}
          {[...model.lines].reverse().map((l) => {
            const s = stroke[l.key];
            const last = l.points.at(-1)!;
            return (
              <g key={l.key} data-line={l.key}>
                <polyline points={l.points.map((p) => `${x(p.at)},${y(p.total)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash} strokeOpacity={s.opacity} strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={x(last.at)} cy={y(last.total)} r={l.key === "now" ? 3.2 : 2.2} fill={s.color} fillOpacity={s.opacity} />
              </g>
            );
          })}
          {tags.map((t) => (
            <text key={t.key} x={W - R + 8} y={t.y + fs * 0.8} fontSize={fs} fill="var(--foreground)">
              {t.lines.map((s, i) => <tspan key={i} x={W - R + 8} dy={i === 0 ? 0 : line} fontWeight={i === 0 ? 600 : 400} fill={i === 0 ? t.color : "var(--muted-foreground)"}>{s}</tspan>)}
            </text>
          ))}
        </svg>
      </div>
      {model.rate && <p className="widget-text-xs mt-0.5" data-rate>{model.rate.sentence}</p>}
      {detail === "narrow" && tall && <p className="widget-text-xs mt-0.5 text-muted-foreground">{said}</p>}
      {tall && model.notes.map((n) => <p key={n} className="widget-text-xs mt-0.5 text-muted-foreground">{n}</p>)}
    </div>
  );
}
