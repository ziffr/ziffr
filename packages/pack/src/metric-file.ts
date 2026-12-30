// The Metric file format, ziffr.metric/1 (GLOSSARY: Metric Description, Metric Catalog, Pack): a Metric Description
// written as a file, without owner, Submitters or values, as a Metric Catalog entry in a Pack. The schema below is the
// only definition, checked wherever such a file is read, and docs/reference is generated from it.
// Format /2 (spec 0060) adds the Calculation Note; /1 is read for ever and means what it always meant.
// Format /3 (spec 0107) adds the Allowed range as a suggestion; /1 and /2 read as "no range".
// Format /6 (spec 0119) adds "Hide from lists"; left out, the Metric is shown.
// Security: a file holds no person, no value and no web address; a Derived Metric's formula is only read, never run.
import { checkFormat, parseJson, type FormatCheck, type Schema } from "./json-check.js";
import { plainText } from "./file-text.js";
import { cleanTagNames, TAG_NAME_MAX, TAGS_PER_ENTRY } from "./tag-names.js";
import { formulaSyntaxProblem, FORMULA_LIMITS } from "./formula-check.js";
import { ATTAINMENT_METHODS, type Aggregation, type AttainmentMethod, type Format, type Period, type Polarity, type SourceId, type SubmissionRule, type UnitPosition } from "./kinds.js";

/** The first format, which Ziffr writes for a Metric without a Calculation Note, so an older Ziffr reads it. */
export const METRIC_FILE_FORMAT = "ziffr.metric/1";
/** The format with the Calculation Note (spec 0060). */
export const METRIC_FILE_FORMAT_2 = "ziffr.metric/2";
/** The format with the Allowed range (spec 0107). */
export const METRIC_FILE_FORMAT_3 = "ziffr.metric/3";
/** The format with the Rating kind and its Scale (spec 0122): an older Ziffr refuses it with "this Ziffr reads ...". */
export const METRIC_FILE_FORMAT_4 = "ziffr.metric/4";
/** The format with "Ask for a note" (spec 0064): only the setting, never a note. */
export const METRIC_FILE_FORMAT_5 = "ziffr.metric/5";
/** The format with "Hide from lists" (spec 0119; GLOSSARY: Hidden Metric): a file without the field is not hidden. */
export const METRIC_FILE_FORMAT_6 = "ziffr.metric/6";
/** Every Metric file format Ziffr ever published, oldest first. */
export const METRIC_FILE_FORMATS = [METRIC_FILE_FORMAT, METRIC_FILE_FORMAT_2, METRIC_FILE_FORMAT_3, METRIC_FILE_FORMAT_4, METRIC_FILE_FORMAT_5, METRIC_FILE_FORMAT_6] as const;
/** The limits of a Scale, the same as the core's rating-scale.ts (a test there keeps both in step). */
export const SCALE_LIMITS = { stepsMin: 2, stepsMax: 12, label: 40, value: 1000 } as const;
/** The exact limits a Metric file is held to; name, unit and decimals as the Metric form keeps them. */
export const METRIC_FILE_LIMITS = { bytes: 16_384, depth: 4, name: 120, description: 1000, calculationNote: 1000, unit: 20, category: 60, tags: 12, tag: 30, entryTags: TAGS_PER_ENTRY, magnitude: 1e15 } as const;

/** A Metric Description as a file (GLOSSARY: Metric Description), in the newest format. Fields left out take the
 * defaults of the Metric form. `formula` makes it a Derived Metric; in a Pack it names other entries by their key. */
export type MetricFile = {
  format: (typeof METRIC_FILE_FORMATS)[number];
  name: string;
  description?: string;
  /** Format /4: "rating" for a Metric whose values are Steps of a Scale; left out, a Number. */
  kind?: "number" | "rating";
  /** Format /4: the Steps of a Rating, lowest first; a Step with no value is "Not applicable". */
  scale?: { label: string; value: number | null }[];
  /** Format /2: how it is calculated (GLOSSARY: Calculation Note). */
  calculationNote?: string;
  /** Format /2: short words the Metric answers to (GLOSSARY: Other Name), written by the Pack's author. */
  otherNames?: string[];
  category?: string;
  industries?: string[];
  segments?: string[];
  tags?: string[];
  period: Period;
  aggregation: Aggregation;
  polarity: Polarity;
  unit?: string;
  unitPosition?: UnitPosition;
  valueFormat?: Format;
  decimals?: number;
  submissionRule?: SubmissionRule;
  targetMin?: number;
  targetMax?: number;
  /** Format /3: the lowest and highest value it can hold, a suggestion of the Pack's author (GLOSSARY: Allowed range). */
  allowedMin?: number;
  allowedMax?: number;
  attainmentMethod?: AttainmentMethod;
  sources?: SourceId[];
  /** Format /6: the Metric is made hidden from lists (GLOSSARY: Hidden Metric). Never a permission. */
  hidden?: boolean;
  /** Format /5: when Ziffr asks for a note with a value (GLOSSARY: Value Note); left out, always. */
  askForNote?: "always" | "off_target_or_unusual" | "never";
  formula?: string;
};

const TAG: Schema = { type: "string", pattern: "^[a-z][a-z0-9-]{0,29}$", description: "a key in lower case, such as “saas” or “b2b”" };
const tags = (what: string): Schema => ({ type: "array", maxItems: METRIC_FILE_LIMITS.tags, items: TAG, description: `The kinds of ${what} it suits; left out, any.` });
const bound = (what: string): Schema => ({ type: "number", minimum: -METRIC_FILE_LIMITS.magnitude, maximum: METRIC_FILE_LIMITS.magnitude, description: `The ${what} of its Target Range.` });

/** The JSON Schema of ziffr.metric/1: the one definition the checks run and docs/reference is generated from. */
export const METRIC_FILE_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.metric-1.json",
  title: "Ziffr Metric Description (ziffr.metric/1)",
  description: "A Metric Description written as a file, without owner, Submitters or values: a Metric Catalog entry. It holds no code.",
  type: "object",
  properties: {
    format: { const: METRIC_FILE_FORMAT, description: "The format and its version." },
    name: { ...plainText(METRIC_FILE_LIMITS.name), minLength: 1 },
    description: plainText(METRIC_FILE_LIMITS.description),
    category: plainText(METRIC_FILE_LIMITS.category, "plain text, without markup or web addresses, such as “Revenue”"),
    industries: tags("business, such as “saas” or “retail”"),
    segments: tags("customers, such as “b2b” or “b2c”"),
    tags: { type: "array", maxItems: METRIC_FILE_LIMITS.entryTags, items: { ...plainText(TAG_NAME_MAX * 4), minLength: 1 }, description: `Up to ${METRIC_FILE_LIMITS.entryTags} Tags a Metric made from this entry gets: free words of at most ${TAG_NAME_MAX} characters, plain text, without commas. Not the industry and segment keys above.` },
    period: { enum: ["day", "week", "month", "quarter", "year"], description: "How often it has a value. A Derived Metric (one with a formula) may have a longer period than the entries it reads, such as a week from daily entries, each combined by its own aggregation; never a shorter one." },
    aggregation: { enum: ["sum", "average", "last", "none"], description: "How its values combine over longer periods." },
    polarity: { enum: ["higher", "lower", "target"], description: "Whether higher, lower or a range of values is good." },
    unit: plainText(METRIC_FILE_LIMITS.unit, "plain text, without markup or web addresses, such as “€” or “hours”"),
    unitPosition: { enum: ["before", "after"], description: "Which side of the number the unit stands on; left out, after." },
    valueFormat: { enum: ["number", "currency", "percent"], description: "What kind of number it counts; left out, number." },
    decimals: { type: "integer", minimum: 0, maximum: 6 },
    submissionRule: { enum: ["reject", "overwrite", "add", "keep_both", "average", "min", "max"], description: "How a period's value is made from several values: reject keeps the first, overwrite and keep_both the last, add sums, average, min and max take all of them; left out, overwrite." },
    targetMin: bound("lower end"),
    targetMax: bound("upper end"),
    attainmentMethod: { enum: [...ATTAINMENT_METHODS], description: "How its Attainment is computed; left out, the Workspace's way." },
    sources: { type: "array", maxItems: 7, items: { enum: ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"] }, description: "Where its values may arrive from; left out, every Source." },
    formula: { type: "string", maxLength: FORMULA_LIMITS.length, pattern: "^[a-z0-9{}()+\\-*/. ]*$", description: "a formula of + - * /, brackets, numbers, {key} of another entry and target({key}) for its target, such as “{revenue} / {orders}”" },
  },
  required: ["format", "name", "period", "aggregation", "polarity"],
  additionalProperties: false,
};

/** Schema /2 made from schema /1: the same file, with the Calculation Note held to `note`. */
export function metricFileSchema2(note: Schema = plainText(METRIC_FILE_LIMITS.calculationNote), base: Schema = METRIC_FILE_SCHEMA): Schema {
  const { format, name, description, ...rest } = base.properties!;
  void format;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.metric-2.json",
    title: "Ziffr Metric Description (ziffr.metric/2)",
    description: "A Metric Description written as a file, as ziffr.metric/1, with the Calculation Note: what counts and what does not, where the figure comes from and which adjustments are made. It holds no code.",
    properties: {
      format: { const: METRIC_FILE_FORMAT_2, description: "The format and its version." },
      name,
      description,
      calculationNote: { ...note, description: "How it is calculated: what counts and what does not, where the figure comes from, adjustments. Plain text, without markup or web addresses." },
      ...rest,
    },
  };
}

const allowedEnd = (what: string): Schema => ({ type: "number", minimum: -METRIC_FILE_LIMITS.magnitude, maximum: METRIC_FILE_LIMITS.magnitude, description: `The ${what} value the Metric can hold: a suggestion of the Pack's author, which the Workspace may change. A Derived Metric has none.` });

/** The most Other Names an entry brings, and the most characters of one: the limits of a Metric in the app (other-names.ts in the core). */
export const METRIC_FILE_OTHER_NAMES = { count: 10, chars: 60 } as const;

const OTHER_NAMES: Schema = {
  type: "array",
  maxItems: METRIC_FILE_OTHER_NAMES.count,
  items: { ...plainText(METRIC_FILE_OTHER_NAMES.chars, "plain text, without markup or web addresses, such as “flowers”"), minLength: 1 },
  description: `Up to ${METRIC_FILE_OTHER_NAMES.count} short words the Metric answers to, in any language, of at most ${METRIC_FILE_OTHER_NAMES.chars} characters each: Quick add and assistants find the Metric by them. The Pack's author writes them for everyone; a Metric of a Workspace keeps its own to itself.`,
};

/** The JSON Schema of ziffr.metric/2: with the Calculation Note and the Other Names a Pack's author writes. */
export const METRIC_FILE_2_SCHEMA: Schema = (() => {
  const base = metricFileSchema2();
  const { calculationNote, ...rest } = base.properties!;
  return { ...base, properties: { calculationNote, otherNames: OTHER_NAMES, ...rest } };
})();

/** The JSON Schema of ziffr.metric/3: as /2, with the Allowed range as a suggestion (spec 0107). */
export const METRIC_FILE_3_SCHEMA: Schema = metricFileSchema3(METRIC_FILE_2_SCHEMA);

/** Schema /3 made from schema /2: the same file, with the two ends of an Allowed range. */
export function metricFileSchema3(base: Schema): Schema {
  const { format, targetMax, ...rest } = base.properties!;
  void format;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.metric-3.json",
    title: "Ziffr Metric Description (ziffr.metric/3)",
    description: "A Metric Description written as a file, as ziffr.metric/2, with an Allowed range a Pack's author suggests: the lowest and highest value the Metric can hold, such as 0 to 100 for a share. It holds no code.",
    properties: { format: { const: METRIC_FILE_FORMAT_3, description: "The format and its version." }, ...rest, targetMax, allowedMin: allowedEnd("lowest"), allowedMax: allowedEnd("highest") },
  };
}

/** The JSON Schema of ziffr.metric/4: as /3, with the Rating kind and its Scale (spec 0122). */
export const METRIC_FILE_4_SCHEMA: Schema = metricFileSchema4(METRIC_FILE_3_SCHEMA);

/** Schema /4 made from schema /3 (the Workspace Export makes it from its own looser /3): the same file, with the kind and the Scale. */
export function metricFileSchema4(base: Schema): Schema {
  const { format, ...rest } = base.properties!;
  void format;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.metric-4.json",
    title: "Ziffr Metric Description (ziffr.metric/4)",
    description: "A Metric Description written as a file, as ziffr.metric/3, with the Rating kind: a Metric whose values are Steps of a Scale, such as 1 to 5. It holds no code.",
    properties: {
      format: { const: METRIC_FILE_FORMAT_4, description: "The format and its version." },
      kind: { enum: ["number", "rating"], description: "What its values are; left out, number." },
      scale: {
        type: "array", minItems: SCALE_LIMITS.stepsMin, maxItems: SCALE_LIMITS.stepsMax,
        items: { type: "object", properties: { label: { ...plainText(SCALE_LIMITS.label), minLength: 1 }, value: { oneOf: [{ type: "number", minimum: 0, maximum: SCALE_LIMITS.value }, { type: "null" }] } }, required: ["label", "value"], additionalProperties: false },
        description: "The Steps of a Rating, lowest first; a Step with the value null is “Not applicable” and counts in no average.",
      },
      ...rest,
    },
  };
}

/** The JSON Schema of ziffr.metric/5: as /4, with when to ask for a note (spec 0064). */
export const METRIC_FILE_5_SCHEMA: Schema = metricFileSchema5(METRIC_FILE_4_SCHEMA);

/** The JSON Schema of ziffr.metric/6: as /5, with "Hide from lists" (spec 0119). */
export const METRIC_FILE_6_SCHEMA: Schema = metricFileSchema6(METRIC_FILE_5_SCHEMA);

/** Schema /6 made from schema /5: the same file, with "Hide from lists", a boolean and nothing else. */
export function metricFileSchema6(base: Schema): Schema {
  const { format, ...rest } = base.properties!;
  void format;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.metric-6.json",
    title: "Ziffr Metric Description (ziffr.metric/6)",
    description: "A Metric Description written as a file, as ziffr.metric/5, with whether the Metric is made hidden from lists. It is a display setting, never a permission.",
    properties: {
      format: { const: METRIC_FILE_FORMAT_6, description: "The format and its version." },
      hidden: { type: "boolean", description: "Whether the Metric is made hidden from lists; left out, not. A hidden Metric is drawn on no dashboard or deck, shared with nobody and not offered." },
      ...rest,
    },
  };
}

/** Schema /5 made from schema /4 (the Workspace Export makes it from its own looser /4): the same file, with "Ask for a note". */
export function metricFileSchema5(base: Schema): Schema {
  const { format, ...rest } = base.properties!;
  void format;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.metric-5.json",
    title: "Ziffr Metric Description (ziffr.metric/5)",
    description: "A Metric Description written as a file, as ziffr.metric/4, with when Ziffr asks for a note with a value. It holds the setting only, never a note, and no code.",
    properties: {
      format: { const: METRIC_FILE_FORMAT_5, description: "The format and its version." },
      askForNote: { enum: ["always", "off_target_or_unusual", "never"], description: "When Ziffr asks for a note with a value; left out, always. A Derived Metric has none." },
      ...rest,
    },
  };
}

/** The schemas a Metric file is checked against, by its format; /3 is the newest and left out, it is the Metric file's own. */
export type MetricFileSchemas = { v1: Schema; v2: Schema; v3?: Schema; v4?: Schema; v5?: Schema; v6?: Schema };

const FORMAT = {
  family: "ziffr.metric",
  meaning(m: MetricFile, at: (path: string, message: string) => void) {
    if (m.targetMin !== undefined && m.targetMax !== undefined && m.targetMin > m.targetMax) at("targetMin", "is above targetMax: the lower end of a Target Range comes first.");
    // The Allowed range (spec 0107): the same rules as the Metric form and the core (cleanAllowedRange, allowed-range.ts in
    // the core; a test there keeps both in step). Only /3 has the fields, the schema refuses them elsewhere.
    if (m.allowedMin !== undefined && m.allowedMax !== undefined && m.allowedMin > m.allowedMax) at("allowedMin", "is above allowedMax: the lowest allowed comes first.");
    if (m.allowedMin !== undefined || m.allowedMax !== undefined) {
      if (m.formula !== undefined) at("allowedMin", "A Derived Metric is computed; nobody sends it values, so it has no allowed range.");
      for (const k of ["targetMin", "targetMax"] as const) {
        const v = m[k];
        if (v !== undefined && ((m.allowedMin !== undefined && v < m.allowedMin) || (m.allowedMax !== undefined && v > m.allowedMax))) at(k, "lies outside the allowed range: widen the range or change the Target Range.");
      }
    }
    // A Rating (spec 0122, as rating-scale.ts in the core): only /4 has the fields, the schema refuses them elsewhere.
    if (m.kind === "rating" || m.scale !== undefined) {
      if (m.kind !== "rating") at("scale", "belongs to a Rating: set kind to \"rating\".");
      else if (m.scale === undefined) at("scale", "A Rating needs its Scale.");
      else {
        const labels = new Set<string>();
        let nulls = 0, last = -Infinity;
        m.scale.forEach((st, i) => {
          if (labels.has(st.label.toLowerCase())) at(`scale[${i}].label`, "repeats another Step's label.");
          labels.add(st.label.toLowerCase());
          if (st.value === null) nulls++;
          else if (st.value <= last) at(`scale[${i}].value`, "must rise from one Step to the next.");
          else last = st.value;
        });
        if (nulls > 1) at("scale", "has more than one Step without a value.");
        // The Target of a Rating is one Step to reach (as ratingTargetRefusal in the core): higher is better takes targetMin, lower takes targetMax, a range none.
        const steps = new Set(m.scale.flatMap((st) => (st.value === null ? [] : [st.value])));
        const [fit, other] = m.polarity === "lower" ? (["targetMax", "targetMin"] as const) : (["targetMin", "targetMax"] as const);
        if (m.targetMin !== undefined || m.targetMax !== undefined) {
          if (m.polarity === "target") at("polarity", "A Rating with a range as its aim has no Step to reach: leave targetMin and targetMax out.");
          else if (m[other] !== undefined) at(other, `A Rating where ${m.polarity} is better takes its Target as ${fit} only.`);
          else if (m[fit] !== undefined && !steps.has(m[fit]!)) at(fit, "must be the number of one of the Scale's Steps.");
        }
      }
      if (m.formula !== undefined) at("kind", "A Derived Metric is a Number; a Rating takes no formula.");
      if (m.submissionRule !== undefined && m.submissionRule !== "overwrite" && m.submissionRule !== "reject") at("submissionRule", "A Rating takes only overwrite or reject.");
    }
    if (m.askForNote !== undefined && m.formula !== undefined) at("askForNote", "A Derived Metric takes no values, so it asks for no note.");
    if (m.sources && new Set(m.sources).size !== m.sources.length) at("sources", "names a Source twice.");
    if (m.tags) {
      // The same rules as a Tag typed in the app (spec 0038): normalised, 1 to 32 characters, plain, each Tag once.
      m.tags.forEach((t, i) => { const one = cleanTagNames([t], 1); if ("error" in one) at(`tags[${i}]`, one.error); });
      const names = m.tags.map((t) => cleanTagNames([t], 1)).flatMap((r) => ("names" in r ? r.names : []));
      if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) at("tags", "names a Tag twice.");
    }
    if (m.otherNames) {
      // The same folding as the app's matcher (other-names.ts in the core): capitals and width forms do not make a name another.
      const fold = (t: string) => t.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
      const seen = new Set<string>([fold(m.name)]);
      m.otherNames.forEach((n, i) => {
        const at_ = `otherNames[${i}]`;
        if (n !== n.normalize("NFC").replace(/\s+/gu, " ").trim()) at(at_, "has extra spaces or line breaks, or is not in normal Unicode form.");
        else if (!/[\p{L}\p{N}\p{S}]/u.test(n)) at(at_, "has no letter, number or sign.");
        else if (seen.has(fold(n))) at(at_, "repeats the Metric's name or another Other Name.");
        seen.add(fold(n));
      });
    }
    for (const k of ["industries", "segments"] as const) if (m[k] && new Set(m[k]).size !== m[k]!.length) at(k, "names a kind twice.");
    if (m.formula !== undefined) {
      const why = formulaSyntaxProblem(m.formula);
      if (why) at("formula", why);
      else if (m.sources) at("sources", "A Derived Metric is computed; values do not arrive for it, so it has no Sources.");
    }
  },
};

/** Checks a Metric file's text: size and depth, the schema, then what the schema cannot say. A formula is checked as
 * written here; which entries it names is checked by the Pack it is in. */
export function checkMetricFile(textIn: string): FormatCheck<MetricFile> {
  const parsed = parseJson(textIn, { maxBytes: METRIC_FILE_LIMITS.bytes, maxDepth: METRIC_FILE_LIMITS.depth });
  if (!parsed.ok) return parsed;
  return checkMetricFileValue(parsed.value, parsed.lines);
}

/** Checks a Metric file already read from JSON (`lines` names where each path starts, when known). `schemas` are the
 * Workspace Export's looser variants; every other check is the same. */
export function checkMetricFileValue(value: unknown, lines: Map<string, number> = new Map(), schemas: MetricFileSchemas = { v1: METRIC_FILE_SCHEMA, v2: METRIC_FILE_2_SCHEMA }): FormatCheck<MetricFile> {
  const format = (value as { format?: unknown } | null)?.format;
  const schema = format === METRIC_FILE_FORMAT_6 ? (schemas.v6 ?? METRIC_FILE_6_SCHEMA) : format === METRIC_FILE_FORMAT_5 ? (schemas.v5 ?? METRIC_FILE_5_SCHEMA) : format === METRIC_FILE_FORMAT_4 ? (schemas.v4 ?? METRIC_FILE_4_SCHEMA) : format === METRIC_FILE_FORMAT_3 ? (schemas.v3 ?? METRIC_FILE_3_SCHEMA) : format === METRIC_FILE_FORMAT_2 ? schemas.v2 : schemas.v1;
  return checkFormat({ ...FORMAT, reads: METRIC_FILE_FORMATS, schema }, value, lines);
}

