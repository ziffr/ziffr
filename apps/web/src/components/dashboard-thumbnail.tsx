// A wireframe thumbnail of a dashboard's real layout (GLOSSARY: Dashboard, Widget): one rounded tile per widget at its
// place on the 12-column grid, marked by the kind of widget. It carries geometry and kind only, never a value,
// a title or a Metric name, so it cannot show more than the person may see. Decoration: hidden from screen readers
// (the card's own words say what the dashboard is). Shared by the Dashboards list; the Gallery and the New dashboard
// window can take it later.
import { THUMB, type ThumbBlock } from "@ziffr/core/dashboard-thumbnail-geometry";

// Drawn like the Content icons: thin lines of one weight, nothing filled. A tile is the card's ground with a hairline
// border on a quiet ground (design tokens only), so it follows every Theme, dark mode and High contrast. The kinds are
// told apart by the little mark inside, not by colour.

/** The little mark inside a tile, drawn only when the tile is big enough to hold it. Stroked only, never filled. */
function Mark({ b }: { b: ThumbBlock }) {
  const pad = Math.min(4, b.w / 6, b.h / 6);
  const x = b.x + pad, y = b.y + pad, w = b.w - 2 * pad, h = b.h - 2 * pad;
  if (w < 6 || h < 4) return null;
  const line = (at: number, share: number) => <line key={at} x1={x} x2={x + w * share} y1={at} y2={at} />;
  /** As many lines as fit, evenly spaced from the top, one per width given. */
  const lines = (shares: number[]) => shares.filter((_, i) => h > 2 + i * 5).map((share, i) => line(y + 1 + i * 5, share));
  const mark = () => {
    switch (b.kind) {
      case "stat": // a big number: two short lines, in the middle
        return <>{line(y + h / 2 - (h > 8 ? 2.5 : 0), 0.45)}{h > 8 && line(y + h / 2 + 2.5, 0.25)}</>;
      case "chart": // a line chart: a rising polyline
        return <polyline points={`${x},${y + h * 0.85} ${x + w * 0.3},${y + h * 0.45} ${x + w * 0.55},${y + h * 0.65} ${x + w},${y + h * 0.15}`} />;
      case "list": // rows of a list or table
        return <>{lines([1, 0.7, 1])}</>;
      case "goal": { // a Goal: a line with a small ring on it
        const r = Math.min(3, h / 3), cx = x + w * 0.65, cy = y + h / 2;
        return <><line x1={x} x2={cx - r} y1={cy} y2={cy} /><circle cx={cx} cy={cy} r={r} /><line x1={cx + r} x2={x + w} y1={cy} y2={cy} /></>;
      }
      default: // text: short lines
        return <>{lines([0.85, 0.55])}</>;
    }
  };
  return <g fill="none" stroke="var(--muted-foreground)" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">{mark()}</g>;
}

/** The thumbnail: the box of 12:5 with a tile for each widget (`blocks` from the core's `thumbnailBlocks`). */
export function DashboardThumbnail({ blocks, className = "" }: { blocks: ThumbBlock[]; className?: string }) {
  return (
    // The lines keep their weight in pixels however wide the card is.
    <svg aria-hidden focusable="false" viewBox={`0 0 ${THUMB.width} ${THUMB.height}`} className={`block aspect-[12/5] w-full rounded-md bg-[var(--muted)] [&_*]:[vector-effect:non-scaling-stroke] ${className}`} preserveAspectRatio="xMidYMid meet">
      {blocks.length === 0 && <rect x={THUMB.width * 0.3} y={THUMB.height * 0.35} width={THUMB.width * 0.4} height={THUMB.height * 0.3} rx={4} fill="none" stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray="3 3" />}
      {blocks.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={Math.min(3, b.w / 4, b.h / 4)} fill="var(--card)" stroke="var(--border)" strokeWidth={1} />
          <Mark b={b} />
        </g>
      ))}
    </svg>
  );
}
