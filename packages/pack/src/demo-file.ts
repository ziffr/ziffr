// The demo file of a Partner Kit, `demo.json`, ziffr.demo/1 (spec 0005; GLOSSARY: Partner Kit, Pack): made-up numbers,
// targets and a few comments for the Metrics of one Starter Kit. Its fields are a subset of a Showcase File's Metric, with
// the same meaning: positions count periods, 0 the oldest, the last one today's, so every date is relative to today.
// Security: untrusted input, bounded and strict: no people, no channels, no calendar dates, no unknown fields.
import { plainText, itemKey } from "./file-text.js";
import { checkFormat, parseJson, type FormatCheck, type Schema } from "./json-check.js";
import type { Pack } from "./pack.js";

/** The format of a demo file. */
export const DEMO_FILE_FORMAT = "ziffr.demo/1";

/** The limits a demo file is held to. */
export const DEMO_FILE_LIMITS = { bytes: 262_144, depth: 6, metrics: 50, periods: 120, note: 280, magnitude: 1e12, periodsDefault: 24 } as const;

/** One Metric's made-up numbers, named by the key of its Metric Catalog entry in the kit. */
export type DemoMetric = {
  id: string;
  shape?: "steady-growth" | "fast-growth" | "seasonal" | "volatile" | "flat" | "declining" | "recovering";
  level?: number;
  from?: number;
  to?: number;
  periods?: number;
  seed?: number;
  values?: number[];
  points?: { at: number; value?: number; note?: string }[];
  targets?: { at: number; value: number }[];
};
/** A demo file as read. */
export type DemoFile = { format: typeof DEMO_FILE_FORMAT; metrics: DemoMetric[] };

const L = DEMO_FILE_LIMITS;
const num: Schema = { type: "number", minimum: -L.magnitude, maximum: L.magnitude };
const at: Schema = { type: "integer", minimum: 0, maximum: L.periods - 1 };
const object = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: "object", properties, required, additionalProperties: false });
const list = (items: Schema, max: number): Schema => ({ type: "array", minItems: 1, maxItems: max, items });

/** The schema of a demo file. */
export const DEMO_FILE_SCHEMA: Schema = object(
  {
    format: { const: DEMO_FILE_FORMAT },
    metrics: list(
      object(
        {
          id: itemKey("the key of a Metric Catalog entry of the kit"),
          shape: { enum: ["steady-growth", "fast-growth", "seasonal", "volatile", "flat", "declining", "recovering"], description: "How the made-up numbers move. Not with values." },
          level: num,
          from: num,
          to: num,
          periods: { type: "integer", minimum: 1, maximum: L.periods },
          seed: { type: "integer", minimum: 0, maximum: 2147483647 },
          values: list(num, L.periods),
          points: list(object({ at, value: num, note: { ...plainText(L.note), minLength: 1 } }, ["at"]), L.periods),
          targets: list(object({ at, value: num }, ["at", "value"]), L.periods),
        },
        ["id"],
      ),
      L.metrics,
    ),
  },
  ["format", "metrics"],
);

/** Checks a demo file's text against its schema, and, when the kit's Pack is given, that it fills only its Metrics. */
export function checkDemoFile(text: string, pack?: Pack): FormatCheck<DemoFile> {
  const parsed = parseJson(text, { maxBytes: L.bytes, maxDepth: L.depth });
  if (!parsed.ok) return parsed;
  const entries = pack && new Map((pack.contents.metrics ?? []).map((m) => [m.key, m]));
  return checkFormat<DemoFile>(
    {
      family: "ziffr.demo",
      reads: [DEMO_FILE_FORMAT],
      schema: DEMO_FILE_SCHEMA,
      meaning: (demo, problem) => {
        const seen = new Set<string>();
        demo.metrics.forEach((m, i) => {
          const here = `metrics[${i}]`;
          if (seen.has(m.id)) problem(`${here}.id`, `“${m.id}” is listed twice.`);
          seen.add(m.id);
          const entry = entries?.get(m.id);
          if (entries && !entry) problem(`${here}.id`, `“${m.id}” is not a Metric Catalog entry of this Starter Kit.`);
          if (entry && (entry.total || entry.metric.formula !== undefined)) problem(`${here}.id`, `“${m.id}” is calculated from other Metrics, so it takes no numbers of its own.`);
          if (m.values && ["shape", "level", "from", "to", "periods", "seed"].some((k) => k in m)) problem(`${here}.values`, "gives the numbers itself: leave out shape, level, from, to, periods and seed.");
          if ((m.from === undefined) !== (m.to === undefined)) problem(here, "needs both “from” and “to”, or neither.");
          if (m.level !== undefined && m.from !== undefined) problem(`${here}.level`, "cannot go with “from” and “to”.");
          const count = m.values?.length ?? m.periods ?? L.periodsDefault;
          for (const field of ["points", "targets"] as const) {
            const taken = new Set<number>();
            m[field]?.forEach((p, n) => {
              if (p.at >= count) problem(`${here}.${field}[${n}].at`, `is past the last period: this Metric has ${count}.`);
              if (taken.has(p.at)) problem(`${here}.${field}[${n}].at`, "is given twice.");
              taken.add(p.at);
            });
          }
          m.points?.forEach((p, n) => {
            if (p.value === undefined && p.note === undefined) problem(`${here}.points[${n}]`, "needs a “value” or a “note”.");
          });
        });
      },
    },
    parsed.value,
    parsed.lines,
  );
}
