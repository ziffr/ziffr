// The picture on the card of one of Ziffr's own Packs (GLOSSARY: Pack, Sample Data): a small dashboard with a slide of
// the Pack's deck behind it. Plain markup and SVG, no state and no measuring, so the server's render is the picture.
import type { KitBox, KitSlide, KitThumb, KitTile } from "@ziffr/core/kit-thumb";
import { compactValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { cn } from "@/lib/utils";

/** A series as points of a 100 by 40 box, a little air above and below. */
const points = (values: number[]) => {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${36 - ((v - low) / (high - low || 1)) * 32}`).join(" ");
};

function Line({ values, colour }: { values: number[]; colour: string }) {
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="size-full" fill="none">
      <polyline points={`0,40 ${points(values)} 100,40`} fill={colour} opacity="0.14" />
      <polyline points={points(values)} stroke={colour} strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Bars({ values, colour }: { values: number[]; colour: string }) {
  const high = Math.max(...values.map(Math.abs)) || 1;
  const step = 100 / values.length;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="size-full" fill={colour}>
      {values.map((v, i) => { const h = 4 + (Math.abs(v) / high) * 34; return <rect key={i} x={i * step + step * 0.15} y={40 - h} width={step * 0.7} height={h} opacity={i === values.length - 1 ? 1 : 0.55} />; })}
    </svg>
  );
}

/** How far the newest value is toward its target (a percentage without one: toward 100). */
const reached = (t: KitTile) => Math.max(0.05, Math.min(1, t.values.at(-1)! / (t.target || (t.unit === "%" ? 100 : Math.max(...t.values) * 1.15) || 1)));

function Gauge({ share, colour }: { share: number; colour: string }) {
  return (
    <svg viewBox="0 0 100 52" className="size-full" fill="none" strokeWidth="10">
      <path d="M 8 48 A 42 42 0 0 1 92 48" stroke="var(--border)" />
      <path d="M 8 48 A 42 42 0 0 1 92 48" stroke={colour} pathLength={100} strokeDasharray={`${share * 100} 100`} />
    </svg>
  );
}

function Tile({ tile: t, colour, numberStyle, className }: { tile: KitTile; colour: string; numberStyle: NumberStyle; className?: string }) {
  return (
    <div className={cn("relative flex min-h-0 min-w-0 flex-col gap-0.5 rounded-[var(--radius-control)] border border-border bg-[var(--card)] px-1.5 py-1", className)}>
      <span className="truncate text-[0.625rem] leading-3 text-muted-foreground">{t.label}</span>
      {(t.view === "number" || t.view === "gauge" || t.view === "progress") && <span className="fig truncate text-xs leading-4 font-semibold sm:text-sm sm:leading-4.5">{compactValue(t, t.values.at(-1)!, numberStyle)}</span>}
      <div className={cn("min-h-0 flex-1", t.view === "gauge" && "sm:absolute sm:right-1 sm:bottom-1 sm:h-5 sm:w-10")}>
        {t.view === "gauge" ? <Gauge share={reached(t)} colour={colour} />
          : t.view === "progress" ? <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full" style={{ width: `${reached(t) * 100}%`, background: colour }} /></div>
          : t.view === "bars" ? <Bars values={t.values} colour={colour} />
          : <Line values={t.values} colour={colour} />}
      </div>
    </div>
  );
}

const place = (b: KitBox) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
const SHAPE = [3, 5, 4, 6, 5, 7, 6, 8];

function Box({ box, accent, rule }: { box: KitBox; accent: string; rule: string }) {
  return (
    <div className="absolute overflow-hidden" style={{ ...place(box), ...(box.kind === "card" ? { border: `1px solid ${rule}`, borderTop: `2px solid ${accent}` } : {}) }}>
      {box.kind === "line" && <Line values={SHAPE} colour={accent} />}
      {box.kind === "bars" && <Bars values={SHAPE} colour={accent} />}
      {box.kind === "bridge" && (
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="size-full" fill={accent}>
          {[[4, 24], [14, 10], [8, 6], [14, 8], [8, 32]].map(([y, h], i) => <rect key={i} x={i * 20 + 3} y={i === 4 ? 8 : y} width="14" height={h} opacity={i === 0 || i === 4 ? 1 : 0.55} />)}
        </svg>
      )}
      {box.kind === "text" && <div className="mt-0.5 h-1 w-3/4 rounded-full" style={{ background: rule }} />}
      {box.kind === "rows" && [0, 1, 2].map((i) => <div key={i} className="h-1/3" style={{ borderTop: `1px solid ${rule}` }} />)}
    </div>
  );
}

/** The slide of a Pack without a dashboard: its key figures and the first one's chart, so it looks finished. */
function Figures({ figures, accent, rule, numberStyle }: { figures: KitTile[]; accent: string; rule: string; numberStyle: NumberStyle }) {
  return (
    <div className="absolute inset-x-[5%] top-7 bottom-2 flex flex-col gap-1.5 sm:top-9 sm:bottom-3 sm:gap-2">
      <div className="flex gap-1 sm:gap-1.5">
        {figures.map((t) => (
          <div key={t.label} className="min-w-0 flex-auto px-1 pt-0.5 max-[359px]:nth-3:hidden sm:py-1" style={{ border: `1px solid ${rule}`, borderTop: `2px solid ${accent}` }}>
            <span className="block truncate text-[0.625rem] leading-3 opacity-70">{t.label}</span>
            <span className="fig block truncate text-xs leading-4 font-semibold">{compactValue(t, t.values.at(-1)!, numberStyle)}</span>
          </div>
        ))}
      </div>
      <div className="min-h-0 flex-1"><Line values={figures[0]!.values} colour={accent} /></div>
    </div>
  );
}

function Slide({ slide, colour, numberStyle, className }: { slide: KitSlide; colour: string; numberStyle: NumberStyle; className: string }) {
  const c = slide.colors ?? { surface: "var(--card)", ink: "var(--foreground)", accent: colour, rule: "var(--border)" };
  return (
    <div data-kit-slide className={cn("absolute overflow-hidden rounded-[var(--radius-control)] border border-border shadow-sm", className)} style={{ background: c.surface, color: c.ink }}>
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: c.accent }} />
      <p className="absolute inset-x-[5%] top-2 truncate text-[0.625rem] leading-3 font-semibold sm:text-xs">{slide.title}</p>
      {slide.figures.length ? <Figures figures={slide.figures} accent={c.accent} rule={c.rule} numberStyle={numberStyle} />
        : slide.boxes.map((b, i) => <Box key={i} box={b} accent={c.accent} rule={c.rule} />)}
    </div>
  );
}

/** The card picture. `turn` picks the dashboard's series colour, so that neighbouring cards differ. */
export function KitThumbnail({ thumb: { tiles, slide }, turn, numberStyle }: { thumb: KitThumb; turn: number; numberStyle: NumberStyle }) {
  const colour = `var(--chart-${(turn % 5) + 1})`;
  const [head, second, wide] = tiles;
  // Two layouts, so that two neighbours do not read as one: the chart under the two numbers, or beside them.
  const beside = turn % 3 === 2;
  return (
    <div className="relative h-28 overflow-hidden border-b border-border bg-[var(--muted)] sm:h-44">
      {slide && <Slide slide={slide} colour={colour} numberStyle={numberStyle} className={tiles.length ? "top-2 right-2 h-[calc(100%-1rem)] w-[68%]" : "inset-x-[8%] inset-y-2"} />}
      {head && (
        <div data-kit-dashboard className={cn(
          // A phone has the height for one row under the slide's title; from sm up it is a small grid.
          "absolute bottom-1.5 left-2 grid gap-1 rounded-[var(--radius-control)] border border-border bg-[var(--muted)] p-1 shadow-md max-sm:right-2 max-sm:h-[4.625rem] max-sm:grid-cols-4",
          slide ? "sm:h-[72%] sm:w-[70%]" : "max-sm:h-[calc(100%-1rem)] sm:inset-x-2 sm:top-2",
          wide ? (beside ? "sm:grid-cols-5 sm:grid-rows-2" : "sm:grid-cols-2 sm:grid-rows-2") : "sm:grid-cols-2")}>
          <Tile tile={head} colour={colour} numberStyle={numberStyle} className={wide && beside ? "sm:col-span-2" : undefined} />
          {second && <Tile tile={second} colour={colour} numberStyle={numberStyle} className={wide && beside ? "sm:col-span-2 sm:row-start-2" : undefined} />}
          {wide && <Tile tile={wide} colour={colour} numberStyle={numberStyle} className={cn("max-sm:col-span-2", beside ? "sm:col-span-3 sm:col-start-3 sm:row-span-2 sm:row-start-1" : "sm:col-span-2")} />}
        </div>
      )}
    </div>
  );
}
