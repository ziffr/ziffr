// An Offered Metric's tile on a Dashboard (GLOSSARY: Offered Metric, Offer; spec 0088 ticket 5): the latest value, its name and
// the Workspace it comes from, read-only. "Not available" names nothing; "No longer available" says the Offer ended. Draws
// only what an Offer carries (the block is cut on the server), and is never reached while Offers are switched off.
import Link from "next/link";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import { OFFERED_WORDS } from "@ziffr/core/offered-limits";
import type { OfferedTile } from "@ziffr/core/offered-dashboards";

/** The words of a tile that shows no number. */
const WORDS = { not_available: "Not available", no_longer_available: "No longer available", too_many: OFFERED_WORDS.perDashboard } as const;

/** One Offered Metric tile; text wraps so a narrow phone screen never scrolls sideways. */
export function OfferedTileBody({ tile, numberStyle }: { tile: OfferedTile; numberStyle: NumberStyle }) {
  if (tile.state !== "available") {
    return <div className="flex h-full items-center justify-center p-4 text-center text-xs text-muted-foreground">{WORDS[tile.state]}</div>;
  }
  const { metric } = tile;
  const last = metric.series.at(-1);
  return (
    <div className="flex h-full min-w-0 flex-col justify-center gap-1 p-4">
      <p className="break-words text-sm text-muted-foreground">{tile.page ? <Link href={`/metrics/offered/${metric.id}`} className="underline-offset-2 hover:underline">{metric.name}</Link> : metric.name}</p>
      <p className="break-words text-3xl font-semibold tabular-nums">{last ? formatValue(metric, last.value, numberStyle) : "No values yet"}</p>
      <p className="break-words text-xs text-muted-foreground print:hidden">Offered by {metric.source_workspace_name}{metric.owner_name ? `, owner ${metric.owner_name}` : ""}</p>
    </div>
  );
}
