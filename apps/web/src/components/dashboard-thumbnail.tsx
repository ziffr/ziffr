// A wireframe thumbnail of a dashboard's real layout (GLOSSARY: Dashboard, Widget): one rounded block per widget at its
// place on the 12-column grid, tinted and marked by the kind of widget. It carries geometry and kind only, never a value,
// a title or a Metric name, so it cannot show more than the person may see. Decoration: hidden from screen readers
// (the card's own words say what the dashboard is). Shared by the Dashboards list; the Gallery and the New dashboard
// window can take it later.
import { THUMB, type ThumbBlock, type ThumbKind } from "@ziffr/core/dashboard-thumbnail-geometry";

// Design tokens only: the chart colours (and the muted one for text) as a wash for the block and a full tone for its mark.
const LOOK: Record<ThumbKind, { wash: string; tone: string }> = {
  stat: { wash: "fill-[color-mix(in_oklab,var(--chart-1)_28%,transparent)]", tone: "fill-[var(--chart-1)] stroke-[var(--chart-1)]" },
  chart: { wash: "fill-[color-mix(in_oklab,var(--chart-2)_26%,transparent)]", tone: "fill-[var(--chart-2)] stroke-[var(--chart-2)]" },
  list: { wash: "fill-[color-mix(in_oklab,var(--chart-3)_26%,transparent)]", tone: "fill-[var(--chart-3)] stroke-[var(--chart-3)]" },
  goal: { wash: "fill-[color-mix(in_oklab,var(--chart-4)_28%,transparent)]", tone: "fill-[var(--chart-4)] stroke-[var(--chart-4)]" },
  text: { wash: "fill-[color-mix(in_oklab,var(--muted-foreground)_16%,transparent)]", tone: "fill-[var(--muted-foreground)] stroke-[var(--muted-foreground)]" },
};

/** The little mark inside a block, drawn only when the block is big enough to hold it. */
function Mark({ b }: { b: ThumbBlock }) {
  const { tone } = LOOK[b.kind];
  const pad = Math.min(3, b.w / 6, b.h / 6);
  const x = b.x + pad, y = b.y + pad, w = b.w - 2 * pad, h = b.h - 2 * pad;
  if (w < 6 || h < 4) return null;
  switch (b.kind) {
    case "stat": // a big number: one fat bar with a short one under it
      return <g className={tone} stroke="none"><rect x={x} y={y + h * 0.15} width={w * 0.6} height={Math.min(h * 0.4, 9)} rx={1.2} />{h > 12 && <rect x={x} y={y + h * 0.15 + Math.min(h * 0.4, 9) + 2} width={w * 0.35} height={1.8} rx={0.9} opacity={0.6} />}</g>;
    case "chart": // a line chart: a rising polyline
      return <polyline className={tone} fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" points={`${x},${y + h * 0.85} ${x + w * 0.3},${y + h * 0.5} ${x + w * 0.55},${y + h * 0.65} ${x + w},${y + h * 0.15}`} />;
    case "list": // rows of a list or table
      return <g className={tone} stroke="none" opacity={0.8}>{[0, 1, 2].filter((i) => h > 6 + i * 6).map((i) => <rect key={i} x={x} y={y + i * 5} width={w * (i === 1 ? 0.7 : 1)} height={2} rx={1} />)}</g>;
    case "goal": // a Goal: a ringed dot on a track
      return <g className={tone}><rect x={x} y={y + h / 2 - 1} width={w} height={2} rx={1} stroke="none" opacity={0.45} /><circle cx={x + w * 0.65} cy={y + h / 2} r={Math.min(3.2, h / 3)} fill="none" strokeWidth={1.4} /></g>;
    default: // text: short lines
      return <g className={tone} stroke="none" opacity={0.7}>{[0, 1].filter((i) => h > 5 + i * 5).map((i) => <rect key={i} x={x} y={y + i * 4.5} width={w * (i === 0 ? 0.85 : 0.55)} height={1.6} rx={0.8} />)}</g>;
  }
}

/** The thumbnail: the box of 16:9 with a block for each widget (`blocks` from the core's `thumbnailBlocks`). */
export function DashboardThumbnail({ blocks, className = "" }: { blocks: ThumbBlock[]; className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox={`0 0 ${THUMB.width} ${THUMB.height}`} className={`block aspect-video w-full rounded-md bg-[var(--muted)] ${className}`} preserveAspectRatio="xMidYMid meet">
      {blocks.length === 0 && <rect x={THUMB.width * 0.3} y={THUMB.height * 0.35} width={THUMB.width * 0.4} height={THUMB.height * 0.3} rx={4} fill="none" stroke="var(--border)" strokeDasharray="3 3" />}
      {blocks.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(3, b.w / 4, b.h / 4)} className={LOOK[b.kind].wash} />
          <Mark b={b} />
        </g>
      ))}
    </svg>
  );
}
