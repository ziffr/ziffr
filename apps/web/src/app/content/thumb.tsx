// Content (GLOSSARY: Content, Dashboard, Deck, Deck Template, View Link). The small sketch beside a row. A dashboard is
// drawn from the places and kinds of its widgets; everything else is a fixed picture of its kind. Nothing here draws a
// value or a name, so a sketch reveals no more than the row's words do.
import { DashboardThumbnail } from "@/components/dashboard-thumbnail";
import type { ContentRow } from "@ziffr/core/content-list";

const BOX = "block aspect-[12/5] w-full rounded-md bg-[var(--muted)]";
const INK = "fill-[var(--muted-foreground)]";
const PAPER = "fill-[var(--card)] stroke-[var(--border)]";

/** The sketch of one row; decoration only, hidden from a screen reader. */
export function ContentThumb({ row }: { row: ContentRow }) {
  if (row.kind === "dashboard") return <DashboardThumbnail blocks={row.blocks ?? []} />;
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 192 80" className={BOX}>
      {row.kind === "deck" && (
        <>
          <rect x={30} y={6} width={132} height={68} rx={3} className={PAPER} />
          <rect x={30} y={6} width={5} height={68} className={INK} />
          <rect x={44} y={16} width={70} height={6} rx={2} className={INK} />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={46 + i * 14} y={62 - (i + 2) * 5} width={9} height={(i + 2) * 5} className={INK} opacity={0.5} />)}
          <rect x={124} y={38} width={28} height={10} rx={2} className={INK} opacity={0.7} />
        </>
      )}
      {row.kind === "deck_template" && [0, 1, 2, 3].map((i) => <rect key={i} x={34 + (i % 2) * 64} y={8 + Math.floor(i / 2) * 34} width={60} height={30} rx={3} fill="none" className="stroke-[var(--muted-foreground)]" strokeDasharray="4 3" opacity={0.7} />)}
      {row.kind !== "deck" && row.kind !== "deck_template" && (
        <>
          <rect x={40} y={12} width={112} height={56} rx={6} className={PAPER} />
          <rect x={52} y={24} width={60} height={7} rx={2} className={INK} />
          <rect x={52} y={40} width={88} height={4} rx={2} className={INK} opacity={0.5} />
          <rect x={52} y={50} width={72} height={4} rx={2} className={INK} opacity={0.5} />
        </>
      )}
    </svg>
  );
}
