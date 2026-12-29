// A composed Finding's Panels for programs (spec 0142; GLOSSARY: Panel, Measure, Annotation, Bridge). Pure: turns
// stored Metric ids into slugs and back, and keeps only the parts listed here, each with its shape checked, since what a
// key sends is untrusted. A template's Slot numbers are not part of a dashboard Widget and are left out.
import { Unusable } from "./api-dashboards";
import type { Metric, Panel } from "./types";

/** Most Panels of one Finding, Metrics of one Panel and Annotations of one Panel a key may send. */
const MAX_PANELS = 12, MAX_METRICS = 12, MAX_ANNOTATIONS = 20;

/** A Panel as a program reads and sends it: Metrics by slug. */
export type ApiPanel = Omit<Panel, "metricIds" | "slot"> & { metrics: string[] };

type Check = (v: unknown) => boolean;
const text = (max: number): Check => (v) => typeof v === "string" && v.length <= max;
const oneOf = (...words: string[]): Check => (v) => typeof v === "string" && words.includes(v);
const flag: Check = (v) => typeof v === "boolean";
const object = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
/** An object holding only the listed parts, each of the right shape; the required ones present. */
const shape = (parts: Record<string, Check>, required: string[] = []): Check => (v) =>
  object(v) && required.every((k) => v[k] !== undefined) && Object.entries(v).every(([k, x]) => Object.hasOwn(parts, k) && parts[k](x));

const anchorShape = shape({ type: oneOf("rule", "period", "row"), rule: oneOf("max", "min", "last", "first", "largest-step"), period: text(40), label: text(200) }, ["type"]);
/** Each type of anchor needs its own field (rule, period, or a row's label): without it the Panel cannot be drawn. */
const anchor: Check = (v) => anchorShape(v) && object(v) && v[v.type === "row" ? "label" : (v.type as string)] !== undefined;
const annotation: Check = shape({ kind: oneOf("callout", "ring", "note"), anchor, text: text(500), arrow: flag }, ["kind", "anchor"]);
const period: Check = (v) => v === null || text(40)(v);

const PARTS: Record<string, Check> = {
  type: oneOf("period-bars", "line", "bridge", "ranked", "share", "pictogram"),
  metrics: (v) => Array.isArray(v) && v.length <= MAX_METRICS && v.every(text(200)),
  measure: oneOf("value", "pct-prev", "pct-yoy", "attainment"),
  periods: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 120,
  highlight: text(40),
  projections: flag,
  sharedScale: flag,
  refLine: (v) => v === null || shape({ kind: oneOf("target", "constant", "average"), value: (n) => typeof n === "number" && Number.isFinite(n), label: text(200) }, ["kind"])(v),
  bridge: shape({ mode: oneOf("rows", "variance"), period, from: period }, ["mode"]),
  title: text(500),
  annotations: (v) => Array.isArray(v) && v.length <= MAX_ANNOTATIONS && v.every(annotation),
};

/** The Panels a key sent, with ids for the slugs; only Metrics in `bySlug` (those the key's creator sees) are taken. */
export function panelsFromSlugs(sent: unknown, bySlug: Map<string, Metric>): Panel[] {
  if (!Array.isArray(sent) || sent.length > MAX_PANELS || !sent.every(shape(PARTS, ["type", "metrics"]))) throw new Unusable("“settings.panels” takes a list of panels: type, metrics (slugs) and, optionally, measure, periods, highlight, projections, sharedScale, refLine, bridge, title, annotations.");
  return (sent as ApiPanel[]).map(({ metrics, ...rest }) => ({
    ...rest,
    metricIds: metrics.map((slug) => {
      const m = bySlug.get(slug);
      if (!m) throw new Unusable(`No Metric “${slug.slice(0, 100)}” that the key's creator sees.`);
      return m.id;
    }),
  }));
}

/** Stored Panels with slugs for ids, listed parts only. The caller has checked that every Metric named is one the creator sees. */
export function panelsAsNamed(panels: Panel[], byId: Map<number, Pick<Metric, "slug">>): ApiPanel[] {
  return panels.map((p) => ({
    ...(Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== "metrics" && Object.hasOwn(PARTS, k) && v !== undefined)) as Omit<ApiPanel, "metrics">),
    metrics: (p.metricIds ?? []).map((id) => byId.get(id)!.slug),
  }));
}

/** Whether Panels carry words a reader would see (a title, a reference line's label, an Annotation's text). */
export function panelWords(panels: Panel[] | undefined): boolean {
  return Boolean(panels?.some((p) => p.title || p.refLine?.label || p.annotations?.some((a) => a.text)));
}
