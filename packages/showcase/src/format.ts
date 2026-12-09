// The Showcase File format `ziffr.showcase/1` (GLOSSARY: Showcase File; spec 0098 decisions 1 to 4 and A1 to A3). The
// types are written once, here, as Zod schemas: the TypeScript types, the checked-in JSON Schema and the messages of
// `check` all come from them, so a reference cannot drift from what is accepted. A file is declarative: no code, and
// no formula except a Derived Metric's. Only the Organisation's name, the Workspaces and their Metrics are required.
import { z } from "zod";
import {
  AGGREGATIONS, CATALOG_KEYS, CONNECTOR_KINDS, COUNTRY_CODES, CURRENCIES, DASHBOARD_TEMPLATES, DECK_TEMPLATES, FONTS, FONT_SETS, INDUSTRY_KEYS,
  LIMITS, NUMBER_STYLES, SOURCES, PACK_IDS, PERIODS, POLARITIES, ROLES, SCHEDULES, SHARE_ROLES, SHAPES, SHOWCASE_FORMAT, STANDARD_THEMES, UNITS, WIDGET_VIEWS,
} from "./vocabulary.js";

const oneOf = <T extends string>(list: readonly T[]) => z.enum(list as unknown as [T, ...T[]]);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, "lower-case letters, digits and hyphens, starting with a letter, at most 40 characters");
const name = z.string().min(1).max(LIMITS.name);
const text = z.string().max(LIMITS.text);
const number = z.number().min(-LIMITS.magnitude).max(LIMITS.magnitude);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour as six hex digits, such as #0F5C54");

/** A made-up person of a Workspace: never a real one, so the address must end in `.invalid`, which can never be routed. */
export const PersonSchema = z.strictObject({
  id: slug.describe("Your own short name for the person, used by Groups."),
  name,
  email: z.string().max(120).regex(/^[a-z0-9._+-]+@[a-z0-9.-]+\.invalid$/i, "an address that ends in .invalid, such as sara@example.invalid"),
  role: oneOf(ROLES).describe("The Workspace Role in this Workspace."),
  source: oneOf(SOURCES).optional().describe("The channel this person's values arrive by. Default: the Metric's `source`, else web_form."),
  mix: z.array(z.strictObject({ source: oneOf(SOURCES), percent: z.number().int().min(1).max(100) })).min(1).max(LIMITS.mix).optional().describe("A mix of channels for this person's generated values, such as 70% mail and 30% slack; the percents add up to 100. Drawn from the seed, so the same file gives the same mix."),
});

/** A Group of made-up people. */
export const GroupSchema = z.strictObject({ name, members: z.array(slug).min(1).max(LIMITS.peoplePerWorkspace).describe("People ids.") });

/** A change to one value of a Metric, by its position in the series (0 is the oldest). */
export const PointSchema = z.strictObject({
  at: z.number().int().min(0).max(LIMITS.periods - 1),
  value: number.optional().describe("A corrected number for this period."),
  source: oneOf(SOURCES).optional(),
  submittedBy: name.optional(),
  enteredBy: slug.optional(),
  recordedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day as YYYY-MM-DD").optional().describe("The day it was recorded."),
  note: z.string().min(1).max(LIMITS.note).optional().describe("A note on this value."),
});

/** One Metric: from the Metric Catalog (key, optionally a Pack) or declared (name, unit, period, polarity, aggregation, formula). */
export const MetricSchema = z.strictObject({
  id: slug.describe("Your own short name for the Metric in this Workspace; offers, dashboards and connectors refer to it."),
  key: oneOf(CATALOG_KEYS).optional().describe("A Metric Catalog key. Leave it out to declare the Metric yourself with a name."),
  pack: oneOf(PACK_IDS).optional().describe("The Pack whose Catalog entry `key` names, when several Packs have that key."),
  name: name.optional().describe("Required for a declared Metric; for a Catalog Metric it replaces the Catalog's name."),
  unit: oneOf(UNITS).optional().describe("Declared Metrics only. Default number."),
  period: oneOf(PERIODS).optional().describe("Declared Metrics only. Default month."),
  polarity: oneOf(POLARITIES).optional().describe("Declared Metrics only. Default higher."),
  aggregation: oneOf(AGGREGATIONS).optional().describe("Declared Metrics only. Default last."),
  formula: z.string().min(1).max(LIMITS.formula).optional().describe("Declared Metrics only: a Derived formula, read whole by Ziffr's own parser when the Showcase is built. The only formula a file may hold."),
  shape: oneOf(SHAPES).optional().describe("How the made-up numbers move. Default steady-growth. Not with `values`."),
  level: number.optional().describe("About where the numbers sit. Not with `from` and `to`."),
  from: number.optional().describe("Where the numbers start. With `to`."),
  to: number.optional().describe("Where the numbers end up. With `from`."),
  periods: z.number().int().min(1).max(LIMITS.periods).optional().describe("How many periods of numbers, the newest being today's. Default 24."),
  seed: z.number().int().min(0).max(2147483647).optional().describe("Changes the made-up numbers; the same file with the same seed gives the same numbers every time."),
  values: z.array(number).min(1).max(LIMITS.periods).optional().describe("Literal values, oldest first, the last being the newest period. Instead of `shape`."),
  owner: slug.optional().describe("The id of the person who owns it. Default: the first Owner or Admin of `people`."),
  source: oneOf(SOURCES).optional().describe("The channel this Metric's values arrive by. Default web_form."),
  submittedBy: name.optional().describe("Who sent the values: a person's id, or a name from outside the Workspace."),
  enteredBy: slug.optional().describe("The id of a person who entered the values for the submitter. Must differ from the submitter."),
  late: z.number().int().min(0).max(100).optional().describe("The percent of values recorded late, a week or two after the period ended. Default 0."),
  points: z.array(PointSchema).max(LIMITS.points).optional().describe("Changes to single values: a corrected number, another channel, another submitter, a recording date or a note."),
  targets: z.array(z.strictObject({ at: z.number().int().min(0).max(LIMITS.periods - 1), value: number })).max(LIMITS.points).optional().describe("A target for the period at that position (0 is the oldest period)."),
  projections: z.array(z.strictObject({ at: z.number().int().min(0).max(LIMITS.periods + 24), value: number })).max(LIMITS.points).optional().describe("A projection for the period at that position; may lie after the newest value."),
  tags: z.array(z.string().min(1).max(LIMITS.tagLength)).max(LIMITS.tags).optional().describe("Tags, such as Region or Stage."),
  otherNames: z.array(z.string().min(1).max(LIMITS.otherNameLength)).max(LIMITS.otherNames).optional().describe("Other Names the Metric is known by."),
  totalOf: z.array(slug).min(1).max(LIMITS.totalParts).optional().describe("Makes this a Total of those Metrics (ids of plain Metrics of one period, unit and aggregation). It has no values of its own."),
  submitters: z.array(slug).max(LIMITS.submitters).optional().describe("People who fill this Metric in, by id. Nothing is sent to them: no Prompt is started."),
});

/** One widget of a declared Dashboard or Deck. */
export const WidgetSchema = z.strictObject({ metric: slug.describe("A Metric id of this Workspace."), view: oneOf(WIDGET_VIEWS).optional().describe("Default number.") });

/** A Dashboard: from a Pack's Dashboard Template, or declared widgets. */
export const DashboardSchema = z.strictObject({
  name,
  template: oneOf(DASHBOARD_TEMPLATES).optional().describe("A Dashboard Template name. Either this or `widgets`."),
  widgets: z.array(WidgetSchema).min(1).max(LIMITS.widgetsPerDashboard).optional(),
  owner: slug.optional().describe("The id of the person who owns it. Not built yet: a dashboard belongs to the Workspace's Owner (the Runner says so)."),
});

/** A Deck: from a Pack's Deck Template, or declared widgets. */
export const DeckSchema = z.strictObject({
  name,
  template: oneOf(DECK_TEMPLATES).optional().describe("A Deck Template name. Either this or `widgets`."),
  widgets: z.array(WidgetSchema).min(1).max(LIMITS.widgetsPerDashboard).optional(),
  owner: slug.optional().describe("The id of the person who owns it. Decks are not built yet."),
});

/** An Offer: some of this Workspace's Metrics offered to other Workspaces of the Organisation. */
export const OfferSchema = z.strictObject({
  metrics: z.array(slug).min(1).max(LIMITS.metricsPerWorkspace).describe("Metric ids of this Workspace."),
  to: z.array(slug).min(1).max(LIMITS.workspaces).describe("Workspace slugs; each must accept Offers."),
});

/** What a Workspace should be reached or fed through, as intent only: a file never holds a token, key, password or webhook address. */
export const ConnectorSchema = z.strictObject({
  kind: oneOf(CONNECTOR_KINDS),
  note: text.optional().describe("What it is for, in a sentence."),
  schedule: oneOf(SCHEDULES).optional(),
  metrics: z.array(slug).max(LIMITS.metricsPerWorkspace).optional().describe("Metric ids it carries."),
  program: name.optional().describe("For a crm-feed: the name of the program on the other side, such as an n8n flow."),
  guide: z.string().regex(/^https:\/\/[^\s]{1,200}$/, "an https address").optional().describe("A link to the program's set-up guide."),
});

/** A Theme: a look. Colours, three fonts and a logo file of the folder. */
export const ThemeSchema = z.strictObject({
  name,
  base: oneOf(STANDARD_THEMES).optional().describe("A Theme Ziffr delivers to start from. Default ziffr-light."),
  colors: z.strictObject({ accent: hex.optional(), canvas: hex.optional(), surface: hex.optional(), ink: hex.optional(), muted: hex.optional(), good: hex.optional(), bad: hex.optional() }).optional(),
  fontSet: oneOf(FONT_SETS).optional().describe("Three fonts at once. Not with `fonts`."),
  fonts: z.strictObject({ heading: oneOf(FONTS), body: oneOf(FONTS), figures: oneOf(FONTS) }).optional(),
  logo: z.string().regex(/^logo\/[a-z0-9][a-z0-9._-]{0,60}\.(png|jpe?g)$/, "a path such as logo/fund.png (a PNG or JPEG in the folder's logo folder)").optional().describe("A PNG or JPEG of at most 150 KB."),
});

/** A Share: one Metric, Dashboard or Deck shown to one person or one Group. Exactly one of metric, dashboard, deck and exactly one of person, group. */
export const ShareSchema = z.strictObject({
  metric: slug.optional().describe("A Metric id of this Workspace."),
  dashboard: name.optional().describe("A Dashboard's name."),
  deck: name.optional().describe("A Deck's name."),
  person: slug.optional().describe("A person's id."),
  group: name.optional().describe("A Group's name."),
  role: oneOf(SHARE_ROLES).optional().describe("Default viewer."),
});

/** One Workspace of the Organisation. */
export const WorkspaceSchema = z.strictObject({
  slug: slug.min(2),
  name,
  industry: oneOf(INDUSTRY_KEYS).optional().describe("Default other."),
  country: oneOf(COUNTRY_CODES).optional().describe("Default US."),
  currency: oneOf(CURRENCIES).optional().describe("Default USD."),
  numberStyle: oneOf(NUMBER_STYLES).optional().describe("Default 1,234.5."),
  timeZone: z.string().min(1).max(40).optional().describe("An IANA time zone such as Europe/Berlin. Default UTC."),
  yearStart: z.number().int().min(1).max(12).optional().describe("The month the year starts in. Default 1."),
  theme: name.optional().describe("The name of one of this file's Themes, or a standard Theme. Default ziffr-light."),
  people: z.array(PersonSchema).max(LIMITS.peoplePerWorkspace).optional().describe("Default: a generated cast with plain role names."),
  groups: z.array(GroupSchema).max(LIMITS.groupsPerWorkspace).optional(),
  metrics: z.array(MetricSchema).min(1).max(LIMITS.metricsPerWorkspace),
  dashboards: z.array(DashboardSchema).max(LIMITS.dashboardsPerWorkspace).optional(),
  decks: z.array(DeckSchema).max(LIMITS.decksPerWorkspace).optional(),
  shares: z.array(ShareSchema).max(LIMITS.sharesPerWorkspace).optional().describe("Who sees what. Leave it out and everything is shared as viewer with every person of `people` except its owner; write `[]` to share nothing."),
  offers: z.array(OfferSchema).max(LIMITS.offersPerWorkspace).optional(),
  acceptsOffers: z.boolean().optional().describe("Whether this Workspace takes Offers from the others. Default false."),
  connectors: z.array(ConnectorSchema).max(LIMITS.connectorsPerWorkspace).optional(),
});

/** One entry of a loop's list: a slug, a name and any traits the template may use as `{company.trait}`. */
export const LoopItemSchema = z.looseObject({ slug: slug.min(2), name });

/** A loop: "for each company in this list, make a Workspace like this". The template is checked after the list is applied. */
export const LoopSchema = z.strictObject({
  forEach: z.strictObject({
    as: slug.describe("The word the template uses for one entry, as in {company.name}."),
    in: z.array(LoopItemSchema).min(1).max(LIMITS.loopItems).describe("One entry per Workspace. Traits (text, numbers, true or false, or objects of those) are free."),
  }),
  workspace: z.record(z.string(), z.unknown()).describe("A Workspace (see Workspace) whose text may hold {as.trait} placeholders; checked after the list is applied."),
});

/** The whole file: `showcase.json`. */
export const ShowcaseFileSchema = z.strictObject({
  format: z.literal(SHOWCASE_FORMAT),
  mode: z.literal("showcase").optional().describe("Only showcase (made-up people and numbers) exists for now."),
  organisation: z.strictObject({ name }),
  themes: z.array(ThemeSchema).max(LIMITS.themes).optional(),
  workspaces: z.array(z.union([WorkspaceSchema, LoopSchema])).min(1).max(LIMITS.workspaces),
});

/** The file once loops are applied: only Workspaces. */
export const ExpandedFileSchema = ShowcaseFileSchema.extend({ workspaces: z.array(WorkspaceSchema).min(1) });

/** A Showcase File as written. */
export type ShowcaseFile = z.infer<typeof ShowcaseFileSchema>;
/** One Workspace of a file. */
export type ShowcaseWorkspace = z.infer<typeof WorkspaceSchema>;
/** One Metric of a Workspace. */
export type ShowcaseMetric = z.infer<typeof MetricSchema>;
/** One Share of a Workspace. */
export type ShowcaseShare = z.infer<typeof ShareSchema>;
/** One Theme of a file. */
export type ShowcaseTheme = z.infer<typeof ThemeSchema>;
/** A file with its loops applied. */
export type ExpandedShowcase = z.infer<typeof ExpandedFileSchema>;

/** The JSON Schema of the format, generated from the types above (what a model is given). */
export function showcaseJsonSchema(): unknown {
  const schema = z.toJSONSchema(ShowcaseFileSchema, { target: "draft-2020-12" }) as Record<string, unknown>;
  return { ...schema, $id: "https://ziffr.net/schema/showcase-1.json", title: "Ziffr Showcase File (ziffr.showcase/1)" };
}
