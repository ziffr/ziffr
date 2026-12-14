// What a Widget calls the several Offered Metrics it draws (GLOSSARY: Offered Metric, Offer, Widget; spec 0100, issue #2427): one label
// for each series, the Widget's title, and a stable colour for each source. Pure: it reads nothing, it only words and orders what the
// SERVED tiles already carry (already cut to what an Offer carries). A series that is not served has no tile
// content, so it has no label: nothing of its name can leak, to a Guest or to anyone without the Offer's reach.
/** What the rules need of a served Metric (structural, so this file stays pure and reads no Offer itself). */
export type Served = { id: number; name: string; source_workspace_name: string };

/** How many colours the Theme's categorical palette (`--chart-1` to `--chart-5`) holds; a sixth source reuses one, drawn dashed. */
export const SERIES_COLOURS = 5;

/** One series of an offered Widget as it is named and coloured. */
export type SeriesLabel = {
  /** The Metric's id in its source. */
  id: number;
  /** What the legend and the tooltip call it: the source's name, or the Metric's name. */
  label: string;
  /** What the tooltip adds: the Metric's name when the label is the source, else "Offered by <source>". */
  detail: string;
  /** The source Workspace's name. */
  source: string;
  /** 0 to SERIES_COLOURS - 1: the same source gets the same colour in every Widget that holds the same sources. */
  colour: number;
  /** True from the sixth source on: the colour repeats, so the line is dashed (the legend says so too). */
  dashed: boolean;
};

/** Names the served series, in the order given. The source's name labels a series when the Widget holds Metrics of the same name from
 * different sources (the Metric name alone would say nothing); otherwise the Metric's name labels it and the source is in `detail`.
 * Two series that would still read alike (the same name from the same Workspace) are numbered. Colours follow the SORTED source names,
 * so they do not depend on the order the Widget lists its Metrics in. */
export function seriesLabels(served: readonly Served[]): SeriesLabel[] {
  const sources = [...new Set(served.map((o) => o.source_workspace_name))].sort((a, b) => a.localeCompare(b));
  const byName = new Map<string, Set<string>>();
  for (const o of served) byName.set(o.name, (byName.get(o.name) ?? new Set()).add(o.source_workspace_name));
  const sameNameElsewhere = (o: Served) => (byName.get(o.name)?.size ?? 0) > 1;
  const seen = new Map<string, number>();
  return served.map((o) => {
    const useSource = sameNameElsewhere(o);
    const base = useSource ? o.source_workspace_name : o.name;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const at = sources.indexOf(o.source_workspace_name);
    return {
      id: o.id, label: n > 1 ? `${base} ${n}` : base, detail: useSource ? o.name : `Offered by ${o.source_workspace_name}`, source: o.source_workspace_name,
      colour: at % SERIES_COLOURS, dashed: at >= SERIES_COLOURS,
    };
  });
}

/** The title of a Widget that draws these served series: the Metric's name for one; the shared name and the number of sources when
 * every series has one name ("Annual recurring revenue, from 5 Workspaces"); else "N Metrics". Empty when none is served (a Guest's card has no title). */
export function offeredTitle(served: readonly Served[]): string {
  if (!served.length) return "";
  if (served.length === 1) return served[0].name;
  const names = new Set(served.map((o) => o.name));
  if (names.size === 1) return `${served[0].name}, from ${new Set(served.map((o) => o.source_workspace_name)).size} Workspaces`;
  return `${served.length} Metrics`;
}

/** The served Offered Metrics among a Widget's Metric ids, in the Widget's order; ids with no tile or a tile that is not served are left out. */
export function servedOf<T extends Served>(ids: readonly number[], tiles: Record<number, { state: string; metric?: T }> | undefined): T[] {
  if (!tiles) return [];
  return [...new Set(ids)].flatMap((id) => { const t = tiles[id]; return t?.state === "available" && t.metric ? [t.metric] : []; });
}
