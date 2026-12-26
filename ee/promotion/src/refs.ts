// Promotion (spec 0136): references inside a definition. A part's definition names other parts by their lineage, so two
// Workspaces compare alike; what reaches the person is the part's name. Pure.

/** The mark a reference starts with inside a definition. */
export const REF = "§";

/** A reference that stands for something the person may not see. */
export const HIDDEN_REF = `${REF}hidden`;

/** What a number in a definition refers to, by the key it sits under. */
export type Lookup = {
  metric: (id: number) => string;
  dashboard: (id: number) => string;
  tag: (id: string) => string;
  design: (id: number) => string;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const METRIC_LISTS = new Set(["metricIds", "metric_ids", "metrics", "sectionMetrics"]);
/** Never part of a definition: values and results kept with a widget. */
const DROPPED = new Set(["kept", "latest"]);

/** Every entry of a list of Metric ids goes through the lookup, also one that is no id, which it treats as hidden. */
const numbers = (v: unknown, to: (n: number) => string): unknown => (Array.isArray(v) ? v.map((x) => (typeof x === "object" && x !== null ? x : to(x as number))) : v);

function parsed(text: string): unknown {
  try { return JSON.parse(text); } catch { return text; }
}

function entry(key: string, v: unknown, look: Lookup): unknown {
  if (METRIC_LISTS.has(key)) return numbers(v, look.metric);
  if (key === "metricId" && v !== null && typeof v !== "object") return look.metric(v as number);
  if (key === "dashboardId" && typeof v === "number" && v > 0) return look.dashboard(v);
  if (key === "tagSource" && isObj(v) && typeof v.id === "string") return { ...v, id: look.tag(v.id) };
  if (key === "design" && isObj(v) && typeof v.id === "number") return { ...v, id: look.design(v.id) };
  if (key === "slots" && isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, list]) => [k, numbers(list, look.metric)]));
  if (key === "settings" && typeof v === "string") return withRefs(parsed(v), look);
  return withRefs(v, look);
}

/** A definition with every row id replaced by a reference, without kept values. */
export function withRefs(value: unknown, look: Lookup): unknown {
  if (Array.isArray(value)) return value.map((v) => withRefs(v, look));
  if (!isObj(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !DROPPED.has(k)).map(([k, v]) => [k, entry(k, v, look)]));
}

const REFERENCE = new RegExp(`^${REF}(metric|offered|dashboard|tag|view_design|cell|removed|hidden)(:|$)`);

/** The way back from `withRefs`: every reference replaced by what `id` answers. Other words stay as they are. */
export function withIds(value: unknown, id: (ref: string) => unknown): unknown {
  if (typeof value === "string") return REFERENCE.test(value) ? id(value) : value;
  if (Array.isArray(value)) return value.map((v) => withIds(v, id));
  if (!isObj(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withIds(v, id)]));
}

/** A value written the same way whatever order its keys came in; a missing entry and a null one are alike. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (!isObj(value)) return JSON.stringify(value ?? null);
  return `{${Object.keys(value).filter((k) => value[k] !== null && value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
}

/** A definition's value as it is shown: every reference by name. */
export function named(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (typeof value === "string") return value.startsWith(REF) ? names.get(value) ?? "something you may not see" : value.replace(/\{§([^}]*)\}/g, (_m, ref: string) => `{${names.get(REF + ref) ?? "something you may not see"}}`);
  if (Array.isArray(value)) return value.map((v) => named(v, names));
  if (!isObj(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, named(v, names)]));
}
