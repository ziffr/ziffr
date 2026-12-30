// The Pack format, ziffr.pack/1 (GLOSSARY: Pack): one file of things to add to a Workspace, with no code, and its
// manifest (name, version, author, license). Each item is a document in a format Ziffr already checks, and is checked
// by exactly that format's checks; this file only wraps them. docs/reference is generated from the schemas below.
// Format /2 (spec 0058) adds Positions and Repeats, the places and repeated parts Set up fills; Totals, which add up
// a Repeat; the Packs an item came from (`basedOn`, `from`); and the Pack Guide. Format /3 (spec 0068) adds what a Pack
// declares for its set-up: words, questions and numbers asked. Format /4 (spec 0073) adds Widget Templates. /1, /2 and
// /3 are read for ever and mean what they always meant.
// The one image it may bring is `logo` (spec 0039), held to the shared logo checks. Security: a Pack is untrusted input. Its size, depth and number of items are limited before anything is walked,
// unknown and repeated fields are refused, "__proto__" is read as data, web addresses appear only in `listing`, an
// item may name only items of the same Pack, and texts that address an assistant are reported for a person to see.
import { checkFormat, parseJson, under, type FormatCheck, type Problem, type Schema } from "./json-check.js";
import { itemKey, plainText } from "./file-text.js";
import { checkMetricFileValue, METRIC_FILE_LIMITS, type MetricFile } from "./metric-file.js";
import { checkDashboardTemplateFileValue, dashboardTemplateReferences, DASHBOARD_TEMPLATE_LIMITS, type DashboardTemplateFile } from "./dashboard-template-file.js";
import { checkThemeFileValue, holdsTheme3, THEME_3_SINCE, THEME_FILE_FORMAT_3, THEME_FILE_LIMITS, type ThemeFile } from "./theme-file.js";
import { cleanLogo, logoProblem, PACK_LOGO_MAX_BYTES } from "./logo.js";
import { checkWidgetTemplateFileValue, widgetTemplateReferences, WIDGET_TEMPLATE_LIMITS, type WidgetTemplateFile } from "./widget-template-file.js";
import { isGoalView } from "./kinds.js";
import { deckTemplateReferences, DECK_TEMPLATE_LIMITS } from "./deck-template-file.js";
import { checkAnyDeckTemplateFileValue, DESCRIBED_DECKS_SINCE, DECK_TEMPLATE_FORMAT_4, isDescribedDeckTemplate, type AnyDeckTemplateFile } from "./described-deck-template.js";
import { checkWorkflowTemplateFileValue, WORKFLOW_TEMPLATE_FORMAT_2, WORKFLOW_TEMPLATE_LIMITS, type WorkflowTemplateFile } from "./workflow-template-file.js";
import { checkViewDesignValue, VIEW_LIMITS, type ViewDesign } from "./view-design.js";
import { checkAnalysisRecipeValue, RECIPE_LIMITS, type AnyAnalysisRecipe } from "./analysis-recipe.js";
import { checkPackFormula, type FormulaEntry } from "./formula-check.js";
import { textsAimedAtAssistants } from "./assistant-words.js";
import { AUDIENCE_SCHEMA, checkAudience, type PackAudience } from "./audience.js";
import { checkGuide, guideAsRead, PACK_GUIDE_SCHEMA, type PackGuide } from "./pack-guide.js";
import { checkComesFrom, COMES_FROM_FIELD, type PackComesFrom } from "./comes-from.js";
import { checkPackTags, PACK_TAGS_SCHEMA, TAGS_SINCE } from "./pack-tag.js";
import { checkMadeFor, MADE_FOR_SCHEMA, MADE_FOR_SINCE, type PackSize } from "./made-for.js";
import { checkPositions, POSITION_FIELDS, WRAPPER_FIELDS, type PackPosition, type PackRepeat } from "./pack-positions.js";
import { checkTotals, TOTAL_FIELD, TOTAL_FIELD_7, type PackTotal } from "./pack-totals.js";
import { checkHierarchies, hierarchyBytes, HIERARCHIES_FIELD, PACK_HIERARCHY_LIMITS, TOO_LARGE, type PackHierarchy } from "./pack-hierarchies.js";
import { checkSetUp, setUpProperties } from "./pack-set-up.js";
import { checkOffer, checkOffers, SOLUTION_FIELDS, workspacesField, type PackOffer, type PackPartnerLink, type PackPrice, type PackWorkspace } from "./pack-solutions.js";
import { checkNext, nextField, NEXT_SINCE } from "./pack-next.js";
import type { PackAsk, PackSetUpWords } from "./set-up.js";
export type { PackPartnerLink };
import { checkLookNames, checkPackLookValue, LOOKS_SINCE, PACK_LOOK_LIMITS, type PackLookFile } from "./pack-looks.js";
export { LOOKS_SINCE };

/** The first format, which Ziffr writes for a Pack using nothing newer, so an older Ziffr reads it. */
export const PACK_FORMAT = "ziffr.pack/1";
/** The format with Positions, Repeats, credit and the Pack Guide (spec 0058). */
export const PACK_FORMAT_2 = "ziffr.pack/2";
/** The format with what a Pack declares for its set-up (spec 0068). */
export const PACK_FORMAT_3 = "ziffr.pack/3";
/** The format with Widget Templates (spec 0073). */
export const PACK_FORMAT_4 = "ziffr.pack/4";
/** The format with steps to finish outside Ziffr, `setUp.next` (spec 0068, amendment 2026-12-09). */
export const PACK_FORMAT_5 = "ziffr.pack/5";
/** The format with App Looks (spec 0121). */
export const PACK_FORMAT_6 = "ziffr.pack/6";
/** Every Pack format Ziffr ever published, oldest first. */
/** The format whose Totals may list the entries they add up (spec 0058). */
export const PACK_FORMAT_7 = "ziffr.pack/7";
/** The first Ziffr that reads ziffr.pack/7. */
export const TOTAL_LISTS_SINCE = "0.52";
/** The format with a price, Partner Links and several Workspaces (the file only: installing several comes later). */
export const PACK_FORMAT_8 = "ziffr.pack/8";
/** ziffr.pack/8 plus the list of the automation flows that travel beside the file (spec 0142). */
export const PACK_FORMAT_9 = "ziffr.pack/9";
/** The first Ziffr that reads a list of flows. */
export const FLOWS_SINCE = "0.59";
/** The limits of the flows a Starter Kit lists: how many, bytes of one and of all together, and the shape of a name. */
export const PACK_FLOW_LIMITS = { flows: 30, fileBytes: 524_288, totalBytes: 2 * 1024 * 1024, name: "^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}[.]json$" } as const;
/** One flow a Starter Kit lists: its file name and the SHA-256 of its exact text, which travels beside the file. */
export type PackFlowRef = { file: string; sha256: string };
/** ziffr.pack/8 (and the flows of /9) plus Rating Metrics with their Scale, and the Goal tiles and Goals widgets that show them (specs 0122, 0124). */
export const PACK_FORMAT_10 = "ziffr.pack/10";
/** The first Ziffr that reads ziffr.pack/10. */
export const RATINGS_SINCE = "0.61";
/** The first Ziffr that reads ziffr.pack/8. */
export const SOLUTIONS_SINCE = "0.53";
/** The oldest Ziffr that reads `whatsNew` (GLOSSARY: Version Note): an older one refuses the field as unknown, so a Pack
 * that uses it states at least this `ziffr` minimum. */
export const WHATS_NEW_SINCE = "0.56";
/** Every Pack format this Ziffr reads. */
export const PACK_FORMATS = [PACK_FORMAT, PACK_FORMAT_2, PACK_FORMAT_3, PACK_FORMAT_4, PACK_FORMAT_5, PACK_FORMAT_6, PACK_FORMAT_7, PACK_FORMAT_8, PACK_FORMAT_9, PACK_FORMAT_10] as const;
/** The oldest Ziffr that reads ziffr.pack/4: a Pack of that format states a `ziffr` minimum. */
export const WIDGETS_SINCE = "0.22";
/** The exact limits a Pack is held to (spec 0030): 1 MiB, 200 items, 50 of a kind. Each item is also held to its own
 * format's limits. */
export const PACK_LIMITS = { bytes: 1_048_576, depth: 20, items: 200, perKind: 50, name: 80, summary: 300, author: 80, address: 200, logoBytes: PACK_LOGO_MAX_BYTES, whatsNew: 500, feeds: 10, feedFills: 50, basedOn: 10 } as const;
/** The Automation Templates for Feeds a Pack may name (spec 0043): ids of the list Ziffr ships in docs/automations/feed-templates.json, and only those, so that everything that ends up in someone's n8n was reviewed here. A test holds this list and that file to each other. */
export const FEED_TEMPLATE_IDS = ["google-sheets", "excel", "notion", "stripe", "shopify", "hubspot", "bigquery", "snowflake", "airtable", "hubspot-forecast", "salesforce-forecast", "pipedrive-forecast", "attio-forecast", "zoho-forecast", "servicenow", "zendesk", "netsuite", "zuora", "google-forms", "any"] as const;
/** What Ziffr says of a Pack file from outside the Marketplace, in the spec's words. */
export const UNSIGNED_WARNING = "Uploaded file. The Marketplace did not check it.";
/** The licenses a Pack may carry: CC BY 4.0 or MIT for a free one, the Ziffr Pack License for a paid one. */
export const PACK_LICENSES = ["CC-BY-4.0", "MIT", "Ziffr-Pack-1.0"] as const;

/** The kinds of things a Pack holds, each with the field its document is in and how that document is checked. */
const KINDS = {
  metrics: { field: "metric", what: "Metric Catalog entries", format: "ziffr.metric/1, ziffr.metric/2, ziffr.metric/3, ziffr.metric/5 or ziffr.metric/6", bytes: METRIC_FILE_LIMITS.bytes,
    // A Rating (spec 0122) comes with its Scale, held to the limits of the Metric file; only ziffr.pack/10 may hold one (`meaning`).
    check: checkMetricFileValue },
  dashboards: { field: "template", what: "Dashboard Templates", format: "ziffr.dashboard-template/1", bytes: DASHBOARD_TEMPLATE_LIMITS.bytes, check: checkDashboardTemplateFileValue },
  views: { field: "design", what: "View Designs", format: "ziffr.view/1", bytes: VIEW_LIMITS.bytes, check: (v: unknown, l: Map<string, number>): FormatCheck<ViewDesign> => { const r = checkViewDesignValue(v, l); return r.ok ? { ok: true, value: r.design } : r; } },
  analyses: { field: "recipe", what: "Analysis Recipes", format: "ziffr.analysis/1 or ziffr.analysis/2", bytes: RECIPE_LIMITS.bytes, check: (v: unknown, l: Map<string, number>): FormatCheck<AnyAnalysisRecipe> => { const r = checkAnalysisRecipeValue(v, l); return r.ok ? { ok: true, value: r.recipe } : r; } },
  themes: { field: "theme", what: "Themes", format: "ziffr.theme/1, ziffr.theme/2 or ziffr.theme/3", bytes: THEME_FILE_LIMITS.bytes, check: checkThemeFileValue },
  decks: { field: "template", what: "Deck Templates", format: "ziffr.deck-template/1, ziffr.deck-template/2, ziffr.deck-template/3 or ziffr.deck-template/4", bytes: DECK_TEMPLATE_LIMITS.bytes, check: checkAnyDeckTemplateFileValue },
  workflows: { field: "template", what: "Workflow Templates", format: "ziffr.workflow-template/1", bytes: WORKFLOW_TEMPLATE_LIMITS.bytes, check: checkWorkflowTemplateFileValue },
  widgets: { field: "template", what: "Widget Templates", format: "ziffr.widget-template/1", bytes: WIDGET_TEMPLATE_LIMITS.bytes, check: checkWidgetTemplateFileValue },
  looks: { field: "look", what: "App Looks", format: "App Look", bytes: PACK_LOOK_LIMITS.bytes, check: checkPackLookValue },
} as const;
/** A kind of thing in a Pack, as its manifest names the list. */
export type PackKind = keyof typeof KINDS;
/** The kinds ziffr.pack/1, /2 and /3 hold: every one but those a later format added. */
const KINDS_UP_TO_3 = (Object.keys(KINDS) as PackKind[]).filter((k) => k !== "widgets" && k !== "looks");

/** One item of a Pack: its key, unique in the Pack and kept across versions, and its document. In /2, `from` is the id
 * of the Pack in `basedOn` it came from. */
export type PackItem<F extends string, T> = { key: string; from?: string } & Record<F, T>;
/** A Pack whose items another carries, as it wrote itself: shown as credit, proved by nothing. */
export type PackSource = { id: string; name: string; author: { name: string }; license: (typeof PACK_LICENSES)[number] };
/** A Pack as a file (GLOSSARY: Pack), in any of its formats. */
export type Pack = {
  format: (typeof PACK_FORMATS)[number];
  id: string;
  name: string;
  version: string;
  summary: string;
  /** What is new in this version (GLOSSARY: Version Note), shown before an update is accepted. Needs `ziffr` beside it. */
  whatsNew?: string;
  author: { name: string };
  license: (typeof PACK_LICENSES)[number];
  ziffr?: string;
  /** Whom the Pack is for (spec 0052): ranks it in the Setup Guide, never hides it. Needs `ziffr` beside it. */
  audience?: PackAudience;
  /** Pack Tags: up to five words that help people find the Pack (spec 0072). */
  tags?: string[];
  /** The sizes of screen its publisher says it was made for and checked (GLOSSARY: Made For; spec 0073). */
  madeFor?: PackSize[];
  logo?: string;
  listing?: { homepage?: string; support?: string };
  /** Which Automation Templates fill which of its Metric Catalog entries (spec 0043). Installing makes nothing of it. */
  feeds?: { template: (typeof FEED_TEMPLATE_IDS)[number]; fills: string[] }[];
  /** /2: the places people fill when the Pack is set up (GLOSSARY: Position). */
  positions?: PackPosition[];
  /** /2: the parts Set up makes once for each line of a list (GLOSSARY: Repeat). */
  repeats?: PackRepeat[];
  /** Hierarchies to set up, from ziffr.pack/7 on (spec 0131). */
  hierarchies?: PackHierarchy[];
  /** /9: the automation flows that travel beside the file, each with the SHA-256 of its text (spec 0142). */
  flows?: PackFlowRef[];
  /** /2: the Packs whose items this one carries. */
  basedOn?: PackSource[];
  /** /2: what the creator tells people about it (GLOSSARY: Pack Guide). */
  guide?: PackGuide;
  /** /3: what the preview of its set-up says. */
  setUp?: PackSetUpWords;
  /** /8: what the publisher asks; absent is free. Shown, never charged. */
  price?: PackPrice;
  /** /8: a few words explaining the price. */
  price_description?: string;
  /** /8: days of trial of a priced Starter Kit (`DEFAULT_TRIAL_DAYS` when absent). */
  trial_days?: number;
  /** /8: links to the publisher's own services. */
  partner_links?: PackPartnerLink[];
  /** /8: the Workspaces it sets up when more than one; `contents` is then empty. */
  workspaces?: PackWorkspace[];
  /** /8: the Offers between those Workspaces. */
  offers?: PackOffer[];
  contents: {
    metrics?: (PackItem<"metric", MetricFile> & { per?: string; submitters?: string[]; standIn?: string; viewers?: string[]; editors?: string[]; total?: PackTotal; comesFrom?: PackComesFrom; /** /3: a number asked at set-up. */ ask?: PackAsk })[];
    dashboards?: (PackItem<"template", DashboardTemplateFile> & { per?: string; viewers?: string[]; editors?: string[] })[];
    views?: PackItem<"design", ViewDesign>[];
    analyses?: PackItem<"recipe", AnyAnalysisRecipe>[];
    themes?: PackItem<"theme", ThemeFile>[];
    decks?: PackItem<"template", AnyDeckTemplateFile>[];
    workflows?: (PackItem<"template", WorkflowTemplateFile> & { per?: string })[];
    /** /4: Widget Templates. */
    widgets?: PackItem<"template", WidgetTemplateFile>[];
    /** /6: App Looks. Installing adds them to the saved looks and applies none. */
    looks?: (PackItem<"look", PackLookFile> & { name: string })[];
  };
};

/** An https address: a host of letters, digits, dots and dashes (no user name, so nothing before an @), an optional
 * port, and a path and query without spaces, quotes or angle brackets. */
export const ADDRESS: Schema = {
  type: "string",
  maxLength: PACK_LIMITS.address,
  pattern: "^https://[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?)+(?::[0-9]{1,5})?(?:/[A-Za-z0-9._~%!$&'()*+,;=:@/-]*)?(?:\\?[A-Za-z0-9._~%!$&'()*+,;=:@/?-]*)?$",
  description: "an https address, such as “https://example.com/help”",
};
const item = (kind: PackKind, format: string = KINDS[kind].format, wrapper: Record<string, Schema> = {}, also: string[] = []): Schema => ({
  type: "array",
  maxItems: PACK_LIMITS.perKind,
  description: `${KINDS[kind].what}, each a ${format} document under “${KINDS[kind].field}”.`,
  items: {
    type: "object",
    properties: { key: itemKey("a key unique in the Pack and kept across its versions: lower-case letters, digits and dashes"), ...wrapper, [KINDS[kind].field]: { type: "object", description: `A ${format} document, checked by its own schema.` } },
    required: ["key", ...also, KINDS[kind].field],
    additionalProperties: false,
  },
});

const PACK_ID: Schema = { type: "string", maxLength: 100, pattern: "^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9][a-z0-9-]{0,59}$" };
const AUTHOR: Schema = { type: "object", properties: { name: { ...plainText(PACK_LIMITS.author), minLength: 1 } }, required: ["name"], additionalProperties: false };
const LICENSE: Schema = { enum: [...PACK_LICENSES], description: "CC-BY-4.0 or MIT for a free Pack, Ziffr-Pack-1.0 for a paid one." };

/** The JSON Schema of ziffr.pack/1: the one definition the checks run and docs/reference is generated from. Each
 * item's document is held to its own published schema (metric, dashboard-template, deck-template, view-design,
 * analysis-recipe, workflow-template, theme). */
export const PACK_SCHEMA: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://ziffr.net/schemas/ziffr.pack-1.json",
  title: "Ziffr Pack (ziffr.pack/1)",
  description: "A file of things to add to a Workspace, with no code: Metric Catalog entries, Dashboard and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes, with its name, version, author and license.",
  type: "object",
  properties: {
    format: { const: PACK_FORMAT, description: "The format and its version." },
    id: { ...PACK_ID, description: "the creator's Marketplace handle and a slug, such as “ziffr/saas-metrics”, the same for every version" },
    name: { ...plainText(PACK_LIMITS.name), minLength: 1 },
    version: { type: "string", maxLength: 20, pattern: "^(?:0|[1-9][0-9]{0,5})\\.(?:0|[1-9][0-9]{0,5})\\.(?:0|[1-9][0-9]{0,5})$", description: "three numbers, major, minor and patch, such as “1.2.0”" },
    summary: { ...plainText(PACK_LIMITS.summary), minLength: 1 },
    whatsNew: { ...plainText(PACK_LIMITS.whatsNew, `what is new in this version, shown before an update is accepted: plain text on one line, without markup or web addresses. A Pack that uses it must state a \`ziffr\` minimum of at least ">=${WHATS_NEW_SINCE}", since an older Ziffr refuses the field.`), minLength: 1 },
    author: AUTHOR,
    license: LICENSE,
    ziffr: { type: "string", maxLength: 20, pattern: "^>=(?:0|[1-9][0-9]{0,3})\\.(?:0|[1-9][0-9]{0,3})(?:\\.(?:0|[1-9][0-9]{0,3}))?$", description: "the oldest Ziffr that can install it, such as “>=0.12”" },
    audience: AUDIENCE_SCHEMA,
    tags: PACK_TAGS_SCHEMA,
    madeFor: MADE_FOR_SCHEMA,
    logo: {
      type: "string",
      // 4 base64 characters per 3 bytes, and the longest prefix a data address has.
      maxLength: Math.ceil((PACK_LOGO_MAX_BYTES * 4) / 3) + 30,
      pattern: "^data:image/(?:png|jpeg|svg\\+xml);base64,[A-Za-z0-9+/]+={0,2}$",
      description: `The Pack's one logo, as a PNG, JPEG or plain SVG data address: at most ${PACK_LOGO_MAX_BYTES.toLocaleString("en")} bytes and 512 pixels on each side. Shown only in a bordered box on the Packs page and the Marketplace; Themes of the Pack may use it with "logo": "pack".`,
    },
    listing: {
      type: "object",
      description: "The only place a Pack may hold web addresses, shown on its pages as plain links.",
      properties: { homepage: ADDRESS, support: ADDRESS },
      additionalProperties: false,
    },
    feeds: {
      type: "array",
      maxItems: PACK_LIMITS.feeds,
      description: "Which of Ziffr's n8n templates fill which of the Pack's Metric Catalog entries (spec 0043). Only ids Ziffr ships are accepted. Installing makes nothing of it: after Set up, the page offers the download for the Metrics made from the entries. A Pack that uses it should say so in its `ziffr` minimum version.",
      items: {
        type: "object",
        properties: {
          template: { enum: [...FEED_TEMPLATE_IDS], description: "the id of one of the templates Ziffr ships, such as “google-sheets”" },
          fills: { type: "array", minItems: 1, maxItems: PACK_LIMITS.feedFills, items: itemKey("the key of a Metric Catalog entry of this Pack the template fills") },
        },
        required: ["template", "fills"],
        additionalProperties: false,
      },
    },
    contents: {
      type: "object",
      description: "What installing adds. Nothing in it may hold a web address.",
      properties: Object.fromEntries(KINDS_UP_TO_3.map((k) => [k, item(k)])),
      additionalProperties: false,
    },
  },
  required: ["format", "id", "name", "version", "summary", "author", "license", "contents"],
  additionalProperties: false,
};

const FROM: Schema = { ...PACK_ID, description: "the id of the Pack in “basedOn” this item came from" };

/** Schema /2 made from schema /1: the same file with Positions, Repeats, credit and the Pack Guide, and what the items'
 * wrappers gain. */
function packSchema2(base: Schema): Schema {
  const wrappers: Partial<Record<PackKind, Record<string, Schema>>> = { ...WRAPPER_FIELDS, metrics: { ...WRAPPER_FIELDS.metrics, total: TOTAL_FIELD, comesFrom: COMES_FROM_FIELD } };
  const kinds = KINDS_UP_TO_3.map((k) => [k, item(k, k === "workflows" ? `${KINDS[k].format} or ${WORKFLOW_TEMPLATE_FORMAT_2}` : KINDS[k].format, { ...wrappers[k], from: FROM })]);
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-2.json",
    title: "Ziffr Pack (ziffr.pack/2)",
    description: "A Pack as ziffr.pack/1, which may also name the Positions people fill when it is set up and the parts made once per line (Repeats), add those up in Totals, say where each number comes from, credit the Packs it builds on and carry a Pack Guide.",
    properties: {
      ...base.properties,
      format: { const: PACK_FORMAT_2, description: "The format and its version." },
      ...POSITION_FIELDS,
      basedOn: {
        type: "array",
        maxItems: PACK_LIMITS.basedOn,
        description: "The Packs whose items this one carries, as they wrote themselves: shown as credit.",
        items: {
          type: "object",
          properties: { id: { ...PACK_ID, description: "that Pack's id, such as “ziffr/saas-metrics”" }, name: { ...plainText(PACK_LIMITS.name), minLength: 1 }, author: AUTHOR, license: LICENSE },
          required: ["id", "name", "author", "license"],
          additionalProperties: false,
        },
      },
      guide: PACK_GUIDE_SCHEMA,
      contents: { ...base.properties!.contents, properties: Object.fromEntries(kinds) },
    },
  };
}

/** The JSON Schema of ziffr.pack/2. */
export const PACK_2_SCHEMA: Schema = packSchema2(PACK_SCHEMA);

/** Schema /3 made from schema /2: the same file with what a Pack declares for its set-up. */
function packSchema3(base: Schema): Schema {
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-3.json",
    title: "Ziffr Pack (ziffr.pack/3)",
    description: "A Pack as ziffr.pack/2, which may also declare what its set-up shows and asks: the words of its preview, the questions that fill its Positions and list its Repeats, and numbers written as targets.",
    properties: { ...base.properties, format: { const: PACK_FORMAT_3, description: "The format and its version." }, ...setUpProperties(base.properties!) },
  };
}

/** The JSON Schema of ziffr.pack/3. */
export const PACK_3_SCHEMA: Schema = packSchema3(PACK_2_SCHEMA);

/** Schema /4 made from schema /3: the same file with Widget Templates among its contents. */
function packSchema4(base: Schema): Schema {
  const contents = base.properties!.contents;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-4.json",
    title: "Ziffr Pack (ziffr.pack/4)",
    description: `A Pack as ziffr.pack/3, which may also hold Widget Templates. It states “ziffr”, at least “>=${WIDGETS_SINCE}”.`,
    properties: {
      ...base.properties,
      format: { const: PACK_FORMAT_4, description: "The format and its version." },
      contents: { ...contents, properties: { ...contents.properties, widgets: item("widgets", KINDS.widgets.format, { from: FROM }) } },
    },
  };
}

/** The JSON Schema of ziffr.pack/4. */
export const PACK_4_SCHEMA: Schema = packSchema4(PACK_3_SCHEMA);

/** Schema /5 made from schema /4: the same file whose `setUp` may also list steps to finish outside Ziffr. */
function packSchema5(base: Schema): Schema {
  const setUp = base.properties!.setUp;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-5.json",
    title: "Ziffr Pack (ziffr.pack/5)",
    description: `A Pack as ziffr.pack/4, whose “setUp” may also list “next”, steps to finish outside Ziffr. It states “ziffr”, at least “>=${NEXT_SINCE}”.`,
    properties: {
      ...base.properties,
      format: { const: PACK_FORMAT_5, description: "The format and its version." },
      setUp: { ...setUp, properties: { ...setUp.properties, next: nextField(ADDRESS) } },
    },
  };
}

/** The JSON Schema of ziffr.pack/5. */
export const PACK_5_SCHEMA: Schema = packSchema5(PACK_4_SCHEMA);

/** Schema /6 made from schema /5: the same file with App Looks among its contents. */
function packSchema6(base: Schema): Schema {
  const contents = base.properties!.contents;
  const looks = { ...item("looks", "App Look", { name: { ...plainText(PACK_LOOK_LIMITS.name), minLength: 1 } }, ["name"]), description: "App Looks, each with a name and, under “look”, the colours, fonts, corner radius and shadow of the app's screens as CSS variables, for “light” and “dark”. Installing adds them to the Workspace's saved looks and applies none." };
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-6.json",
    title: "Ziffr Pack (ziffr.pack/6)",
    description: `A Pack as ziffr.pack/5, which may also hold App Looks. It states “ziffr”, at least “>=${LOOKS_SINCE}”.`,
    properties: { ...base.properties, format: { const: PACK_FORMAT_6, description: "The format and its version." }, contents: { ...contents, properties: { ...contents.properties, looks } } },
  };
}

/** The JSON Schema of ziffr.pack/6. */
export const PACK_6_SCHEMA: Schema = packSchema6(PACK_5_SCHEMA);

function packSchema7(base: Schema): Schema {
  const contents = base.properties!.contents!;
  const metrics = contents.properties!.metrics!;
  const entry = metrics.items!;
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-7.json",
    title: "Ziffr Pack (ziffr.pack/7)",
    description: `A Pack as ziffr.pack/6, whose Totals may list the entries they add up and which may hold Hierarchies. It states “ziffr”, at least “>=${TOTAL_LISTS_SINCE}”.`,
    properties: {
      ...base.properties,
      format: { const: PACK_FORMAT_7, description: "The format and its version." },
      hierarchies: HIERARCHIES_FIELD,
      contents: { ...contents, properties: { ...contents.properties, metrics: { ...metrics, items: { ...entry, properties: { ...entry.properties, total: TOTAL_FIELD_7 } } } } },
    },
  };
}

/** The JSON Schema of ziffr.pack/7. */
export const PACK_7_SCHEMA: Schema = packSchema7(PACK_6_SCHEMA);

function packSchema8(base: Schema): Schema {
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-8.json",
    title: "Ziffr Pack (ziffr.pack/8)",
    description: `A Pack as ziffr.pack/7, which may also name a price and trial, list Partner Links, and set up several Workspaces with the Offers between them. It states “ziffr”, at least “>=${SOLUTIONS_SINCE}”.`,
    properties: { ...base.properties, format: { const: PACK_FORMAT_8, description: "The format and its version." }, ...SOLUTION_FIELDS, workspaces: workspacesField(base.properties!) },
  };
}

/** The JSON Schema of ziffr.pack/8. */
export const PACK_8_SCHEMA: Schema = packSchema8(PACK_7_SCHEMA);

function packSchema9(base: Schema): Schema {
  const ref: Schema = { type: "object", properties: { file: { type: "string", maxLength: 85, pattern: PACK_FLOW_LIMITS.name, description: "The flow's file name, as under flows/ in the Starter Kit's folder." }, sha256: { type: "string", pattern: "^[0-9a-f]{64}$", description: "The SHA-256 of the flow's exact text in UTF-8, in hex." } }, required: ["file", "sha256"], additionalProperties: false };
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-9.json",
    title: "Ziffr Pack (ziffr.pack/9)",
    description: `A Pack as ziffr.pack/8 which also lists the automation flows that travel beside it, so that the file's signature covers them. It states “ziffr”, at least “>=${FLOWS_SINCE}”.`,
    properties: { ...base.properties, format: { const: PACK_FORMAT_9, description: "The format and its version." }, flows: { type: "array", minItems: 1, maxItems: PACK_FLOW_LIMITS.flows, items: ref, description: "The flows that travel beside the file, each once." } },
    required: [...(base.required ?? []), "flows"],
  };
}

/** The JSON Schema of ziffr.pack/9. */
export const PACK_9_SCHEMA: Schema = packSchema9(PACK_8_SCHEMA);

function packSchema10(base: Schema): Schema {
  return {
    ...base,
    $id: "https://ziffr.net/schemas/ziffr.pack-10.json",
    title: "Ziffr Pack (ziffr.pack/10)",
    description: `A Pack as ziffr.pack/9 whose Metric Catalog entries may be Ratings with their Scale, shown by Goal tiles and Goals widgets on its Dashboard Templates; it need not list flows. It states “ziffr”, at least “>=${RATINGS_SINCE}”.`,
    properties: { ...base.properties, format: { const: PACK_FORMAT_10, description: "The format and its version." } },
    required: (base.required ?? []).filter((r) => r !== "flows"),
  };
}

/** The JSON Schema of ziffr.pack/10. */
export const PACK_10_SCHEMA: Schema = packSchema10(PACK_9_SCHEMA);

/** The result of checking a Pack: the Pack with what a person must see before installing it, or every problem found. */
export type PackCheck =
  | { ok: true; pack: Pack; items: number; needsOwner: boolean; assistantTexts: { path: string; line: number | null; text: string }[] }
  | { ok: false; problems: Problem[] };

/** The three numbers of a version, to compare. */
const numbers = (v: string) => v.replace(/^>=/, "").split(".").map(Number);
/** Whether version `a` is lower than `b`, by major, minor and patch. */
export function versionBelow(a: string, b: string): boolean {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** Checks a Pack's text before anything is shown or written: size and depth, the manifest, every item by its own
 * format's checks, the references between items, and, when `ziffr` (a Ziffr's version) is given, the Ziffr it needs. */
export function checkPack(textIn: string, ziffr?: string): PackCheck {
  const parsed = parseJson(textIn, { maxBytes: PACK_LIMITS.bytes, maxDepth: PACK_LIMITS.depth });
  if (!parsed.ok) return parsed;
  return checkPackValue(parsed.value, parsed.lines, ziffr);
}

/** Checks a Pack already read from JSON (`lines` names where each path starts, when known). */
export function checkPackValue(value: unknown, lines: Map<string, number> = new Map(), ziffr?: string): PackCheck {
  const format = (value as { format?: unknown } | null)?.format;
  // A format this Ziffr does not read is refused by name before any schema is looked at.
  const schemas: Record<string, Schema> = { [PACK_FORMAT_2]: PACK_2_SCHEMA, [PACK_FORMAT_3]: PACK_3_SCHEMA, [PACK_FORMAT_4]: PACK_4_SCHEMA, [PACK_FORMAT_5]: PACK_5_SCHEMA, [PACK_FORMAT_6]: PACK_6_SCHEMA, [PACK_FORMAT_7]: PACK_7_SCHEMA, [PACK_FORMAT_8]: PACK_8_SCHEMA, [PACK_FORMAT_9]: PACK_9_SCHEMA, [PACK_FORMAT_10]: PACK_10_SCHEMA };
  const schema = typeof format === "string" && Object.hasOwn(schemas, format) ? schemas[format] : PACK_SCHEMA;
  const res = checkFormat({ family: "ziffr.pack", reads: PACK_FORMATS, schema, meaning: (p: Pack, at) => meaning(p, lines, ziffr, at) }, value, lines);
  if (!res.ok) return res;
  // The logo leaves as Ziffr wrote it out itself (an SVG is serialized again from what was parsed): what was checked is
  // exactly what is stored and served.
  const pack = res.value.logo === undefined ? res.value : { ...res.value, logo: cleanLogo(res.value.logo, PACK_LOGO_MAX_BYTES) ?? res.value.logo };
  const kinds = Object.keys(KINDS) as PackKind[];
  const parts = [pack, ...(pack.workspaces ?? [])];
  return {
    ok: true,
    pack,
    items: parts.reduce((all, part) => all + kinds.reduce((n, k) => n + (part.contents[k]?.length ?? 0), 0), 0),
    needsOwner: parts.some((part) => (part.contents.themes?.length ?? 0) > 0),
    // Only the texts people and assistants read: names, descriptions and words, the guide's as a person reads them. Keys,
    // formats and enums cannot hold a sentence, and `listing` holds only addresses.
    assistantTexts: textsAimedAtAssistants({ name: pack.name, summary: pack.summary, whatsNew: pack.whatsNew, author: pack.author, tags: pack.tags, setUp: pack.setUp, positions: pack.positions, repeats: pack.repeats, basedOn: pack.basedOn, hierarchies: pack.hierarchies, guide: pack.guide && guideAsRead(pack.guide), price_description: pack.price_description, partner_links: pack.partner_links?.map(({ title, description }) => ({ title, description })), workspaces: pack.workspaces, contents: pack.contents }).map((t) => ({ ...t, line: lines.get(t.path) ?? null })),
  };
}

/** What the schema cannot say: how many items, keys unique, each item by its own checks, references inside the Pack. */
function meaning(p: Pack, lines: Map<string, number>, ziffr: string | undefined, at: (path: string, message: string) => void, logoChecked = false) {
  if (ziffr && p.ziffr && versionBelow(ziffr, p.ziffr)) {
    at("ziffr", `This Starter Kit needs Ziffr ${p.ziffr.replace(/^>=/, "")} or later; this is Ziffr ${ziffr}.`);
    return;
  }
  if (p.audience !== undefined) checkAudience(p.audience, p.ziffr, at);
  if (p.tags !== undefined) {
    checkPackTags(p.tags, at);
    if (p.ziffr === undefined || versionBelow(p.ziffr, TAGS_SINCE)) at(p.ziffr === undefined ? "tags" : "ziffr", `Starter Kit Tags need the field “ziffr”, at least “>=${TAGS_SINCE}”: an older Ziffr does not read them.`);
  }
  if (p.madeFor !== undefined) {
    checkMadeFor(p.madeFor, at);
    if (p.ziffr === undefined || versionBelow(p.ziffr, MADE_FOR_SINCE)) at(p.ziffr === undefined ? "madeFor" : "ziffr", `“madeFor” needs the field “ziffr”, at least “>=${MADE_FOR_SINCE}”: an older Ziffr does not read it.`);
  }
  if (p.format === PACK_FORMAT_4 && (p.ziffr === undefined || versionBelow(p.ziffr, WIDGETS_SINCE))) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_4} needs the field “ziffr”, at least “>=${WIDGETS_SINCE}”: an older Ziffr does not read it.`);
  if (p.format === PACK_FORMAT_5 && (p.ziffr === undefined || versionBelow(p.ziffr, NEXT_SINCE))) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_5} needs the field “ziffr”, at least “>=${NEXT_SINCE}”: an older Ziffr does not read it.`);
  if (p.format === PACK_FORMAT_6 && (p.ziffr === undefined || versionBelow(p.ziffr, LOOKS_SINCE))) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_6} needs the field “ziffr”, at least “>=${LOOKS_SINCE}”: an older Ziffr does not read it.`);
  if (p.format === PACK_FORMAT_7 && (p.ziffr === undefined || versionBelow(p.ziffr, TOTAL_LISTS_SINCE))) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_7} needs the field “ziffr”, at least “>=${TOTAL_LISTS_SINCE}”: an older Ziffr does not read it.`);
  if (p.whatsNew !== undefined && (p.ziffr === undefined || versionBelow(p.ziffr, WHATS_NEW_SINCE))) at(p.ziffr === undefined ? "whatsNew" : "ziffr", `“whatsNew” needs the field “ziffr”, at least “>=${WHATS_NEW_SINCE}”: an older Ziffr does not read it.`);
  checkLookNames(p.contents.looks, at);
  if (holdsTheme3(p.contents.themes) && (p.ziffr === undefined || versionBelow(p.ziffr, THEME_3_SINCE))) at(p.ziffr === undefined ? "contents.themes" : "ziffr", `A ${THEME_FILE_FORMAT_3} Theme needs the field “ziffr”, at least “>=${THEME_3_SINCE}”: an older Ziffr does not read it.`);
  // The logo of several Workspaces is the Starter Kit's one, checked once.
  if (p.logo !== undefined && !logoChecked) {
    const why = logoProblem(p.logo, PACK_LOGO_MAX_BYTES);
    if (why) at("logo", why);
  }
  if (p.format === PACK_FORMAT_9) {
    if (p.ziffr === undefined || versionBelow(p.ziffr, FLOWS_SINCE)) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_9} needs the field “ziffr”, at least “>=${FLOWS_SINCE}”: an older Ziffr does not read it.`);
    const names = new Set<string>();
    (p.flows ?? []).forEach((f, i) => (names.has(f.file.toLowerCase()) ? at(`flows[${i}].file`, "is listed twice.") : names.add(f.file.toLowerCase())));
  }
  if (p.format === PACK_FORMAT_10) {
    if (p.ziffr === undefined || versionBelow(p.ziffr, RATINGS_SINCE)) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_10} needs the field “ziffr”, at least “>=${RATINGS_SINCE}”: an older Ziffr does not read it.`);
    const names = new Set<string>();
    (p.flows ?? []).forEach((f, i) => (names.has(f.file.toLowerCase()) ? at(`flows[${i}].file`, "is listed twice.") : names.add(f.file.toLowerCase())));
  } else {
    // An older format has no place for a Rating: an older Ziffr would make a Number of it.
    (p.contents.metrics ?? []).forEach((m, i) => {
      if (m?.metric?.kind === "rating" || m?.metric?.scale !== undefined) at(`contents.metrics[${i}].metric.kind`, `A Rating needs ${PACK_FORMAT_10} and Ziffr ${RATINGS_SINCE} or later.`);
    });
  }
  if (p.format === PACK_FORMAT_8 || p.format === PACK_FORMAT_9 || p.format === PACK_FORMAT_10) {
    if (p.format !== PACK_FORMAT_10 && (p.ziffr === undefined || versionBelow(p.ziffr, SOLUTIONS_SINCE))) at(p.ziffr === undefined ? "format" : "ziffr", `${PACK_FORMAT_8} needs the field “ziffr”, at least “>=${SOLUTIONS_SINCE}”: an older Ziffr does not read it.`);
    checkOffer(p, at);
    if (p.workspaces) return severalWorkspaces(p, lines, ziffr, at);
    if (p.offers !== undefined) at("offers", "are between Workspaces: they need “workspaces”.");
  }
  const kinds = (Object.keys(KINDS) as PackKind[]).filter((k) => p.contents[k]);
  const total = kinds.reduce((n, k) => n + p.contents[k]!.length, 0);
  if (total === 0 && !p.hierarchies?.length) at("contents", "holds nothing: a Starter Kit adds at least one thing.");
  if (total > PACK_LIMITS.items) at("contents", `holds ${total} items; at most ${PACK_LIMITS.items} are allowed.`);
  const seen = new Map<string, string>();
  // The items whose documents passed their own format's checks: only those are read for what they name, since a
  // refused document may lack the very fields read.
  const sound = new Set<object>();
  for (const k of kinds) {
    const { field, bytes, check } = KINDS[k];
    (p.contents[k] as Record<string, unknown>[]).forEach((it, i) => {
      const here = `contents.${k}[${i}]`;
      const key = it.key as string;
      if (seen.has(key)) at(`${here}.key`, `“${key}” is the key of ${seen.get(key)} already: every item needs a key of its own.`);
      else seen.set(key, here);
      const doc = it[field];
      const size = new TextEncoder().encode(JSON.stringify(doc)).length;
      if (size > bytes) return at(`${here}.${field}`, `is ${size.toLocaleString("en")} bytes; at most ${bytes.toLocaleString("en")} are allowed for one of ${KINDS[k].what}.`);
      const path = `${here}.${field}`;
      const r = k === "themes"
        ? checkThemeFileValue(doc, new Map(), p.logo === undefined ? "pack-without-logo" : "pack-with-logo")
        : (check as (v: unknown, l: Map<string, number>) => FormatCheck<unknown>)(doc, new Map());
      if (!r.ok) for (const x of r.problems) at(under(path, x).path, x.message);
      else if (p.format === PACK_FORMAT && (doc as { format?: unknown }).format === WORKFLOW_TEMPLATE_FORMAT_2) at(`${path}.format`, `is ${WORKFLOW_TEMPLATE_FORMAT_2}, which a ${PACK_FORMAT} file does not hold: make the Starter Kit “${PACK_FORMAT_2}”.`);
      else sound.add(it);
    });
  }
  // An older Ziffr refuses a Pack holding a Deck Template it cannot read, so the Pack says which Ziffr it needs.
  (p.contents.decks ?? []).forEach((d, i) => {
    if (!sound.has(d) || !isDescribedDeckTemplate(d.template) || (p.ziffr !== undefined && !versionBelow(p.ziffr, DESCRIBED_DECKS_SINCE))) return;
    at(p.ziffr === undefined ? `contents.decks[${i}].template.format` : "ziffr", `${DECK_TEMPLATE_FORMAT_4} needs the field “ziffr”, at least “>=${DESCRIBED_DECKS_SINCE}”: an older Ziffr does not read it.`);
  });
  const isSound = (it: object) => sound.has(it);
  references(p, isSound, at);
  // Everything newer than /1 holds what /2 holds; /1 has none of it, and its schema has refused it already.
  if (p.format === PACK_FORMAT) return;
  checkPositions(p, isSound, at);
  checkTotals(p, at);
  checkHierarchies(p, at);
  checkComesFrom(p, at);
  credit(p, at);
  if (p.guide) checkGuide(p.guide, at);
  checkSetUp(p, isSound, at);
  checkNext(p, at);
}

/** A Starter Kit of several Workspaces: each is held to what a Starter Kit of one is, on its own, so that its items
 * name only its own items and keys are unique in it; what joins them are the Offers. */
function severalWorkspaces(p: Pack, lines: Map<string, number>, ziffr: string | undefined, at: (path: string, message: string) => void) {
  if (Object.keys(p.contents).length) at("contents", "is empty ({}) beside “workspaces”: put the things in a Workspace.");
  for (const f of ["positions", "repeats", "hierarchies", "setUp", "feeds"] as const)
    if (p[f] !== undefined) at(f, "belongs inside a Workspace of “workspaces”.");
  const { id, name, version, summary, author, license, logo, basedOn } = p;
  // The limits over all Workspaces together come first: a file past them is refused before any Workspace is worked through.
  const total = p.workspaces!.reduce((sum, w) => sum + Object.values(w.contents).reduce((n, list) => n + list.length, 0), 0);
  if (total > PACK_LIMITS.items) return at("contents", `The Workspaces hold ${total} items; at most ${PACK_LIMITS.items} are allowed.`);
  if (p.workspaces!.reduce((n, w) => n + (w.hierarchies ? hierarchyBytes(w.hierarchies) : 0), 0) > PACK_HIERARCHY_LIMITS.bytes) return at("workspaces", `Their Hierarchies are ${TOO_LARGE}`);
  const keys = new Set<string>();
  p.workspaces!.forEach((w, i) => {
    const here = `workspaces[${i}]`;
    if (keys.has(w.key)) at(`${here}.key`, `“${w.key}” is the key of two Workspaces.`);
    keys.add(w.key);
    // Its own name and summary are the Workspace's, not the Starter Kit's: only these belong to what is checked.
    const own = { contents: w.contents, positions: w.positions, repeats: w.repeats, hierarchies: w.hierarchies, setUp: w.setUp, feeds: w.feeds };
    const one: Pack = { format: p.format === PACK_FORMAT_10 ? PACK_FORMAT_10 : PACK_FORMAT_7, id, name, version, summary, author, license, ziffr: p.ziffr, logo, basedOn, ...own };
    meaning(one, lines, ziffr, (path, message) => { if (!path.startsWith("basedOn")) at(`${here}.${path}`, message); }, true);
  });
  checkOffers(p, at);
  credit({ ...p, contents: {} }, at);
  if (p.guide) checkGuide(p.guide, at);
}

/** The Packs a Pack builds on are listed once each, and an item is `from` one of them. */
function credit(p: Pack, at: (path: string, message: string) => void) {
  const ids = new Set<string>();
  (p.basedOn ?? []).forEach((b, i) => {
    if (ids.has(b.id)) at(`basedOn[${i}].id`, `“${b.id}” is listed twice.`);
    ids.add(b.id);
  });
  for (const k of Object.keys(p.contents) as PackKind[])
    p.contents[k]!.forEach((it, i) => {
      if (it.from !== undefined && !ids.has(it.from)) at(`contents.${k}[${i}].from`, `names “${it.from}”, which is not a Starter Kit listed in “basedOn”.`);
    });
}

/** Every item names only items of the same Pack: a Slot's suggested entry, a widget's View Design, a formula's inputs. */
function references(p: Pack, sound: (item: object) => boolean, at: (path: string, message: string) => void) {
  const metrics = p.contents.metrics ?? [];
  const keys = (k: PackKind) => new Set((p.contents[k] ?? []).map((x) => x.key));
  const known = { metrics: keys("metrics"), views: keys("views"), themes: keys("themes") };
  const what = { metrics: "a Metric Catalog entry", views: "a View Design", themes: "a Theme" };
  const named = (here: string, refs: Partial<Record<keyof typeof known, { path: string; key: string }[]>>) => {
    for (const k of Object.keys(refs) as (keyof typeof known)[])
      for (const r of refs[k]!) if (!known[k].has(r.key)) at(`${here}.${r.path}`, `names “${r.key}”, which is not ${what[k]} of this Starter Kit.`);
  };
  // A template may fill only entries of this Pack, and is named once, an entry once for it.
  const templates = new Set<string>();
  (p.feeds ?? []).forEach((f, i) => {
    if (templates.has(f.template)) at(`feeds[${i}].template`, `“${f.template}” is named already: list the entries it fills together.`);
    templates.add(f.template);
    const once = new Set<string>();
    f.fills.forEach((k, j) => {
      if (!known.metrics.has(k)) at(`feeds[${i}].fills[${j}]`, `names “${k}”, which is not ${what.metrics} of this Starter Kit.`);
      else if (metrics.some((m) => m.key === k && (m.metric.formula !== undefined || m.total !== undefined))) at(`feeds[${i}].fills[${j}]`, `names “${k}”, a Derived Metric: it is computed and takes no values, so a template cannot fill it.`);
      if (once.has(k)) at(`feeds[${i}].fills[${j}]`, `names “${k}” twice.`);
      once.add(k);
    });
  });
  (p.contents.dashboards ?? []).forEach((d, i) => sound(d) && named(`contents.dashboards[${i}].template`, dashboardTemplateReferences(d.template)));
  (p.contents.decks ?? []).forEach((d, i) => sound(d) && named(`contents.decks[${i}].template`, deckTemplateReferences(d.template)));
  (p.contents.widgets ?? []).forEach((w, i) => sound(w) && named(`contents.widgets[${i}].template`, widgetTemplateReferences(w.template)));
  // A hidden Metric is left out of what people look at (spec 0119 rule 5), so the Pack neither draws it nor shares it.
  const hidden = new Set(metrics.filter((m) => sound(m) && m.metric.hidden === true).map((m) => m.key));
  for (const kind of ["dashboards", "decks", "widgets"] as const)
    (p.contents[kind] ?? []).forEach((t, i) => {
      if (!sound(t)) return;
      const refs = kind === "dashboards" ? dashboardTemplateReferences(t.template as never) : kind === "decks" ? deckTemplateReferences(t.template as never) : widgetTemplateReferences(t.template as never);
      for (const r of refs.metrics ?? []) if (hidden.has(r.key)) at(`contents.${kind}[${i}].template.${r.path}`, `names “${r.key}”, which is hidden from lists: it is drawn on no dashboard, deck or widget.`);
    });
  metrics.forEach((m, i) => {
    for (const role of ["viewers", "editors"] as const)
      if (hidden.has(m.key) && m[role]?.length) at(`contents.metrics[${i}].${role}`, "A Metric hidden from lists is shared with nobody.");
  });
  checkGoals(p, sound, at);
  // A Derived Metric's formula names the Pack's other entries by key, held to every rule a formula in a Workspace is.
  const inputs: FormulaEntry[] = metrics.map((m) => ({ key: m.key, name: m.metric.name, period: m.metric.period, aggregation: m.metric.aggregation, derived: m.metric.formula !== undefined }));
  metrics.forEach((m, i) => {
    // A Total is a Derived Metric too: nobody sends it values, so it has no Allowed range (spec 0107).
    if (m.total !== undefined && (m.metric.allowedMin !== undefined || m.metric.allowedMax !== undefined)) at(`contents.metrics[${i}].metric.allowedMin`, "A Total is computed; nobody sends it values, so it has no allowed range.");
    if (typeof m.metric.formula !== "string") return;
    const why = checkPackFormula(m.metric.formula, inputs, { key: m.key, period: m.metric.period });
    if (why) at(`contents.metrics[${i}].metric.formula`, why);
  });
}

/** A Rating (GLOSSARY: Rating, Goals) shows only on a Dashboard Template's Goal widgets, and a Goal widget only the
 * Pack's own Ratings: each of its Slots suggests one. No deck, widget, formula or Total takes a Rating. */
function checkGoals(p: Pack, sound: (item: object) => boolean, at: (path: string, message: string) => void) {
  const ratings = new Set((p.contents.metrics ?? []).filter((m) => sound(m) && m.metric.kind === "rating").map((m) => m.key));
  (p.contents.dashboards ?? []).forEach((d, i) => {
    if (!sound(d)) return;
    const slots = d.template.slots;
    d.template.widgets.forEach((w, j) => {
      const here = `contents.dashboards[${i}].template.widgets[${j}]`;
      const used = [...w.slots, ...(w.settings?.panels ?? []).flatMap((x) => (x.slot === undefined ? [] : [x.slot]))];
      if (isGoalView(w.view)) {
        if (used.some((n) => !ratings.has(slots[n]?.suggests ?? ""))) at(`${here}.slots`, "A Goal widget shows only Ratings of this Starter Kit: each of its Slots must suggest one.");
      } else if (used.some((n) => ratings.has(slots[n]?.suggests ?? ""))) at(`${here}.slots`, "A Rating shows only on a Goal tile or a Goals widget.");
    });
  });
  for (const kind of ["decks", "widgets"] as const)
    (p.contents[kind] ?? []).forEach((t, i) => {
      if (!sound(t)) return;
      const refs = kind === "decks" ? deckTemplateReferences(t.template as never) : widgetTemplateReferences(t.template as never);
      for (const r of refs.metrics ?? []) if (ratings.has(r.key)) at(`contents.${kind}[${i}].template.${r.path}`, "A Rating shows only on a dashboard's Goal tile or Goals widgets.");
    });
  (p.contents.metrics ?? []).forEach((m, i) => {
    if (!sound(m)) return;
    const inputs = [...String(m.metric.formula ?? "").matchAll(/\{([^{}]+)\}/g)].map((x) => x[1].trim());
    const parts = (m.total && "parts" in m.total && Array.isArray(m.total.parts) ? m.total.parts : []) as unknown[];
    if (inputs.some((k) => ratings.has(k)) || parts.some((k) => ratings.has(String(k))) || (m.total && "of" in m.total && ratings.has(String(m.total.of)))) at(`contents.metrics[${i}]`, "A Rating cannot be added up or computed with.");
  });
}
