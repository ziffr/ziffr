// The Showcase File format `ziffr.showcase/1` (GLOSSARY: Showcase File; spec 0098 decisions 1 to 4 and A1 to A3). The
// types are written once, here, as Zod schemas: the TypeScript types, the checked-in JSON Schema and the messages of
// `check` all come from them, so a reference cannot drift from what is accepted. A file is declarative: no code, and
// no formula except a Derived Metric's. Only the Organisation's name, the Workspaces and their Metrics are required.
import { z } from "zod";
import { AGGREGATIONS, CATALOG_KEYS, CONNECTOR_KINDS, COUNTRY_CODES, CURRENCIES, DASHBOARD_TEMPLATES, DECK_TEMPLATES, FONTS, FONT_SETS, INDUSTRY_KEYS, ALERT_DELIVERIES, ALERT_KINDS, ANSWER_SOURCES, APPROVAL_OUTCOMES, ASKING_DAYS, WORKFLOW_TEMPLATES, LIMITS, NUMBER_STYLES, OPEN_REASONS, REQUIREMENT_LEVELS, SOURCES, PACK_IDS, PERIODS, POLARITIES, ROLES, SCHEDULES, SHARE_ROLES, SHAPES, SHOWCASE_FORMAT, STANDARD_THEMES, UNITS, WIDGET_VIEWS, USE_TYPES } from "./vocabulary.js";

const oneOf = <T extends string>(list: readonly T[]) => z.enum(list as unknown as [T, ...T[]]);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, "lower-case letters, digits and hyphens, starting with a letter, at most 40 characters");
const name = z.string().min(1).max(LIMITS.name);
const text = z.string().max(LIMITS.text);
const number = z.number().min(-LIMITS.magnitude).max(LIMITS.magnitude);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "a colour as six hex digits, such as #0F5C54");

/** A made-up person of a Workspace: never a real one, so the address must end in `.invalid`, which can never be routed. */
export const PersonSchema = z.strictObject({
  id: slug.describe("Your own short name for the person, used by Groups."),
  name: name.describe("The person's made-up name."),
  email: z.string().max(120).regex(/^[a-z0-9._+-]+@[a-z0-9.-]+\.invalid$/i, "an address that ends in .invalid, such as sara@example.invalid").describe("A made-up address that ends in .invalid, which can never be routed."),
  role: oneOf(ROLES).describe("The Workspace Role in this Workspace."),
  source: oneOf(SOURCES).optional().describe("The channel this person's values arrive by. Default: the Metric's `source`, else web_form."),
  mix: z.array(z.strictObject({ source: oneOf(SOURCES).describe("A channel."), percent: z.number().int().min(1).max(100).describe("Its share of this person's values, in percent.") })).min(1).max(LIMITS.mix).optional().describe("A mix of channels for this person's generated values, such as 70% mail and 30% slack; the percents add up to 100. Drawn from the seed, so the same file gives the same mix."),
});

/** A Group of made-up people. */
export const GroupSchema = z.strictObject({ name: name.describe("The Group's name; Shares refer to it."), members: z.array(slug).min(1).max(LIMITS.peoplePerWorkspace).describe("People ids.") });

/** A change to one value of a Metric, by its position in the series (0 is the oldest). */
export const PointSchema = z.strictObject({
  at: z.number().int().min(0).max(LIMITS.periods - 1).describe("The position of the period: 0 is the oldest."),
  value: number.optional().describe("A corrected number for this period."),
  source: oneOf(SOURCES).optional().describe("The channel this value arrived by."),
  submittedBy: name.optional().describe("Who sent this value: a person's id, or a name from outside the Workspace."),
  enteredBy: slug.optional().describe("The id of a person who entered this value for the submitter."),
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
  formula: z.string().min(1).max(LIMITS.formula).optional().describe("Declared Metrics only: a Derived formula, read whole by Ziffr's own parser when the Showcase is built. The only formula a file may hold. It names Metrics of this Workspace as `{id}`; a number another Workspace offers to this one, with `allowCalculations` on its Offer, as `{<workspace-slug>/<metric-id>}`. Such a calculated Metric takes no values, targets, tags or people of its own, and is not drawn or shared in the file yet."),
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
  targets: z.array(z.strictObject({ at: z.number().int().min(0).max(LIMITS.periods - 1).describe("The position of the period: 0 is the oldest."), value: number.describe("The target.") })).max(LIMITS.points).optional().describe("A target for the period at that position (0 is the oldest period)."),
  projections: z.array(z.strictObject({ at: z.number().int().min(0).max(LIMITS.periods + 24).describe("The position of the period: 0 is the oldest."), value: number.describe("The projected number.") })).max(LIMITS.points).optional().describe("A projection for the period at that position; may lie after the newest value."),
  tags: z.array(z.string().min(1).max(LIMITS.tagLength)).max(LIMITS.tags).optional().describe("Tags, such as Region or Stage."),
  otherNames: z.array(z.string().min(1).max(LIMITS.otherNameLength)).max(LIMITS.otherNames).optional().describe("Other Names the Metric is known by."),
  allowedMin: number.optional().describe("The lowest value the Metric can hold (its allowed range). Leave it out when you do not know it. Not above `allowedMax`. A Total or a Derived Metric takes no range: it is left out when the Showcase is built, and so is one the Metric's own `targets` lie outside of."),
  allowedMax: number.optional().describe("The highest value the Metric can hold (its allowed range), such as 100 for a share in percent. Leave it out when you do not know it."),
  totalOf: z.array(slug).min(1).max(LIMITS.totalParts).optional().describe("Makes this a Total of those Metrics (ids of plain Metrics of one period, unit and aggregation). It has no values of its own."),
  submitters: z.array(slug).max(LIMITS.submitters).optional().describe("People who fill this Metric in, by id. Nothing is sent to them: no Prompt is started."),
  proposed: z.number().int().min(1).max(999).optional().describe("The number `n` of the key number in the file's `proposal` that this Metric was built from. Keep it when the person renames or changes the Metric; leave it out for one they added."),
  workflow: slug.optional().describe("The id of one of the Workspace's `workflows` the Metric goes through. Values already in count as through it: no Approval is started."),
});

/** An offered reference: `"<workspace-slug>/<metric-key>"`, the Metric id of the Workspace that offers it (spec 0100 decision 17). */
const offeredRef = z.string().regex(/^[a-z][a-z0-9-]{0,39}\/[a-z][a-z0-9-]{0,39}$/, "an offered reference such as alder/arr: the Workspace's slug, a slash, the Metric's id");

/** The Metric names of a widget (spec 0100 decision 17): `metric`, or `metrics` for a view of several series. Each is an id of this
 * Workspace or an offered reference. */
export const WidgetMetricName = z.union([slug, offeredRef]);

/** One widget of a declared Dashboard or Deck. It names `metric` or `metrics` (not both): each name is a Metric id of this Workspace
 * or, when it holds a slash, a Metric another Workspace of the file offers to this one. */
export const WidgetSchema = z.strictObject({
  metric: WidgetMetricName.optional().describe("A Metric id of this Workspace, or an offered reference `<workspace-slug>/<metric-id>` for a Metric another Workspace offers to this one. Instead of `metrics`."),
  metrics: z.array(WidgetMetricName).min(1).max(LIMITS.seriesPerWidget).optional().describe("Several Metrics for a view of several series (at most 12): ids of this Workspace or offered references. Instead of `metric`."),
  view: oneOf(WIDGET_VIEWS).optional().describe("Default number. A widget with an offered reference must use a view that can draw an offered Metric."),
});

/** The Metric names a widget holds, in order. */
export const widgetMetricNames = (w: { metric?: string | undefined; metrics?: string[] | undefined }): string[] => [...(w.metric !== undefined ? [w.metric] : []), ...(w.metrics ?? [])];
/** Whether a widget's Metric name is an offered reference rather than an id of the own Workspace. */
export const isOfferedRef = (name: string): boolean => name.includes("/");

/** The offered references (`{<workspace-slug>/<metric-id>}`) a Derived formula reads, each once, in order of first use (spec 0104 decision 13). */
export const formulaOfferedRefs = (formula: string | undefined): string[] => [...new Set([...(formula ?? "").matchAll(/\{([^{}\s]*\/[^{}\s]*)\}/g)].map((x) => x[1]!))];
/** Whether a Metric of the file is calculated from numbers another Workspace offers (a declared Metric whose formula reads an offered reference). */
export const isCalculatedOverOffered = (m: { key?: string | undefined; formula?: string | undefined }): boolean => m.key === undefined && formulaOfferedRefs(m.formula).length > 0;

/** A Dashboard: from a Pack's Dashboard Template, or declared widgets. */
export const DashboardSchema = z.strictObject({
  name: name.describe("The Dashboard's name; Shares refer to it."),
  template: oneOf(DASHBOARD_TEMPLATES).optional().describe("A Dashboard Template name. Either this or `widgets`."),
  widgets: z.array(WidgetSchema).min(1).max(LIMITS.widgetsPerDashboard).optional().describe("The widgets of a declared Dashboard, each showing one Metric."),
  owner: slug.optional().describe("The id of the person who owns it. Without one, the Workspace's Owner does. An owner who is a member or guest must see the Metrics on it."),
});

/** A Deck: from a Pack's Deck Template, or declared widgets. */
export const DeckSchema = z.strictObject({
  name: name.describe("The Deck's name; Shares refer to it."),
  template: oneOf(DECK_TEMPLATES).optional().describe("A Deck Template name. Either this or `widgets`."),
  widgets: z.array(WidgetSchema).min(1).max(LIMITS.widgetsPerDashboard).optional().describe("The widgets of a declared Deck, each showing one Metric."),
  owner: slug.optional().describe("The id of the person who owns it. Without one, the Workspace's Owner does."),
});

/** An Offer: some of this Workspace's Metrics offered to other Workspaces of the Organisation. */
export const OfferSchema = z.strictObject({
  metrics: z.array(slug).min(1).max(LIMITS.metricsPerWorkspace).describe("Metric ids of this Workspace."),
  to: z.array(slug).min(1).max(LIMITS.workspaces).describe("Workspace slugs; each must accept Offers."),
  allowCalculations: z.boolean().optional().describe("Whether the receiving Workspaces may keep a copy of these numbers inside a calculated Metric (the switch \"Allow use in calculated Metrics\", spec 0104). Default false. A calculated Metric of a Workspace names the number as `{<workspace-slug>/<metric-id>}` in its `formula`, and only where this is true."),
});

/** What a Workspace should be reached or fed through, as intent only: a file never holds a token, key, password or webhook address. */
export const ConnectorSchema = z.strictObject({
  kind: oneOf(CONNECTOR_KINDS).describe("What sort of connection it stands for."),
  note: text.optional().describe("What it is for, in a sentence."),
  schedule: oneOf(SCHEDULES).optional().describe("How often it would run."),
  metrics: z.array(slug).max(LIMITS.metricsPerWorkspace).optional().describe("Metric ids it carries."),
  program: name.optional().describe("For a crm-feed: the name of the program on the other side, such as an n8n flow."),
  guide: z.string().regex(/^https:\/\/[^\s]{1,200}$/, "an https address").optional().describe("A link to the program's set-up guide."),
});

/** A Pack the file installs: one of those that come with Ziffr, by id. Never a paid Pack, never one from the Marketplace. */
export const PackInstallSchema = z.strictObject({
  pack: z.string().min(3).max(100).describe("The id of a Pack that comes with Ziffr, such as ziffr/saas-metrics. A paid Pack or one from the Marketplace is refused."),
});

/** A simulated Feed: a configured Feed that takes values for some Metrics. It has no Feed Key and nothing can post to it. */
export const FeedSchema = z.strictObject({
  name: name.describe("The Feed's name."),
  system: text.optional().describe("The system it stands for, in a sentence, such as a CRM."),
  metrics: z.array(slug).min(1).max(LIMITS.metricsPerWorkspace).describe("Metric ids it is the Submitter of. Their values are the file's own."),
});

/** A Theme: a look. Colours, three fonts and a logo file of the folder. */
export const ThemeSchema = z.strictObject({
  name: name.describe("The Theme's name; a Workspace's `theme` refers to it."),
  base: oneOf(STANDARD_THEMES).optional().describe("A Theme Ziffr delivers to start from. Default ziffr-light."),
  colors: z.strictObject({ accent: hex.optional().describe("The main colour: buttons, links, the first data colour."), canvas: hex.optional().describe("The page background."), surface: hex.optional().describe("Cards and panels."), ink: hex.optional().describe("Text."), muted: hex.optional().describe("Quieter text and lines."), good: hex.optional().describe("A number moving the right way."), bad: hex.optional().describe("A number moving the wrong way.") }).optional().describe("Colours as six hex digits. Any you leave out come from `base`."),
  fontSet: oneOf(FONT_SETS).optional().describe("Three fonts at once. Not with `fonts`."),
  fonts: z.strictObject({ heading: oneOf(FONTS).describe("The font of headings."), body: oneOf(FONTS).describe("The font of text."), figures: oneOf(FONTS).describe("The font of numbers.") }).optional().describe("Three fonts, one by one. Not with `fontSet`."),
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

const days = z.number().int().min(0).max(LIMITS.historyDays);

/** One step of a declared Workflow. People are named by id; made-up people only. */
export const WorkflowStepSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("remind").describe("Remind the submitter."), daysBefore: z.number().int().min(0).max(30).describe("Days before the due date.") }),
  z.strictObject({ type: z.literal("escalate").describe("Hand a late value on."), to: oneOf(["stand-in", "owner"]).describe("Whom it goes to."), daysAfter: z.number().int().min(0).max(30).describe("Days after the due date.") }),
  z.strictObject({ type: z.literal("check").describe("Check a value for an Unusual Value."), changePct: z.number().int().min(1).max(1000).describe("A change of at least this many percent is unusual."), outsideTarget: z.boolean().optional().describe("Also unusual when the value lies outside its target.") }),
  z.strictObject({ type: z.literal("approve").describe("Ask people to approve."), approvers: z.array(slug).min(1).max(LIMITS.approvers).describe("People ids, in the order they are asked."), values: oneOf(["unusual", "every"]).optional().describe("Which values need approval. Default unusual.") }),
  z.strictObject({ type: z.literal("publish").describe("Publish the value."), lock: z.boolean().optional().describe("Lock the period afterwards.") }),
]);

/** A Workflow: a ready-made `template` or declared `steps`, with the Approvers a template's approve step asks. */
export const WorkflowSchema = z.strictObject({
  id: slug.describe("Your own short name for the Workflow; Metrics refer to it."),
  name: name.describe("The Workflow's name."),
  template: oneOf(WORKFLOW_TEMPLATES).optional().describe("A ready-made set of steps. Either this or `steps`."),
  approvers: z.array(slug).min(1).max(LIMITS.approvers).optional().describe("With a template that approves: the people who approve, by id. Default: the first Owner or Admin."),
  steps: z.array(WorkflowStepSchema).min(1).max(LIMITS.workflowSteps).optional().describe("Declared steps, in order: remind, escalate, check, approve, publish. Either this or `template`."),
  dueWorkingDays: z.number().int().min(0).max(30).optional().describe("Working days after a period ends that values are due. Default 3."),
  asking: z.strictObject({ days: oneOf(ASKING_DAYS).describe("Which days."), hour: z.number().int().min(0).max(23).optional().describe("The hour of the day, 0 to 23.") }).optional().describe("When it would ask on its own. Intent only: stored, never started in a Showcase."),
});

/** One person covering another on one Metric. The covered person is away for the days given. */
export const StandInSchema = z.strictObject({
  metric: slug.describe("A Metric id of this Workspace."),
  submitter: slug.describe("The person who fills the Metric in (one of its `submitters`)."),
  standIn: slug.describe("The person who covers for them."),
  awayFromDay: z.number().int().min(-LIMITS.historyDays).max(LIMITS.historyDays).optional().describe("The first day the submitter is away, as days from today (negative is in the past)."),
  awayToDay: z.number().int().min(-LIMITS.historyDays).max(LIMITS.historyDays).optional().describe("The last day away, as days from today."),
});

/** An Alert on a Metric, made by one person. Anything it would send stays in the Outbox. */
export const AlertSchema = z.strictObject({
  metric: slug.describe("A Metric id of this Workspace."),
  by: slug.optional().describe("The person who made it and is told. Default: the Metric's owner."),
  kind: oneOf(ALERT_KINDS).describe("When it fires."),
  value: z.number().optional().describe("The level, for at_or_above and below."),
  share: z.number().min(1).max(1000).optional().describe("The share in percent, for share_of_target and changed_more."),
  delivery: oneOf(ALERT_DELIVERIES).optional().describe("Default usual."),
});

/** A Prompt that was asked and, mostly, answered, as a record. Nothing was sent. */
export const HistoryPromptSchema = z.strictObject({
  metric: slug.describe("A Metric id of this Workspace."),
  person: slug.describe("Who was asked."),
  periodsAgo: z.number().int().min(0).max(LIMITS.periods - 1).describe("Which period: 0 is the newest, 1 the one before."),
  askedDaysAfterEnd: days.optional().describe("Days after the period ended that it was asked. Default 1."),
  answeredAfterDays: days.optional().describe("Days after it was asked that it was answered. Leave it out for a Prompt still waiting."),
  source: oneOf(ANSWER_SOURCES).optional().describe("The channel it was answered by. Default web_form."),
  reminders: z.array(z.strictObject({ afterDays: days.describe("Days after the Prompt."), state: oneOf(["sent", "skipped"]).optional().describe("Default sent.") })).max(LIMITS.historyReminders).optional().describe("Reminders as past entries: how many days after the Prompt they would have gone, and whether they were sent or skipped. Nothing is sent."),
});

/** An Approval that was asked in a period, with how it went. */
export const HistoryApprovalSchema = z.strictObject({
  metric: slug.describe("A Metric id of this Workspace."),
  periodsAgo: z.number().int().min(0).max(LIMITS.periods - 1).describe("Which period: 0 is the newest."),
  approver: slug.describe("The person who was asked."),
  outcome: oneOf(APPROVAL_OUTCOMES).describe("approved or sent-back are closed; waiting is an Approval that is still stuck."),
  askedDaysAfterEnd: days.optional().describe("Days after the period ended that it was asked."),
  decidedAfterDays: days.optional().describe("Days after it was asked. Ignored for waiting."),
  comment: z.string().min(1).max(LIMITS.note).optional().describe("Why it was sent back, or a word on the approval."),
});

/** A thread of comments on a value, or a To-do. */
export const HistoryThreadSchema = z.strictObject({
  metric: slug.describe("A Metric id of this Workspace."),
  periodsAgo: z.number().int().min(0).max(LIMITS.periods - 1).describe("Which period: 0 is the newest."),
  kind: oneOf(["question", "todo"]).optional().describe("A question about the value (default) or a To-do."),
  by: slug.describe("Who asked or made it."),
  to: slug.describe("Who it is for."),
  text: z.string().min(1).max(LIMITS.text).describe("What was written."),
  daysAfterEnd: days.optional().describe("Days after the period ended that it was made. Default 2."),
  dueInDays: days.optional().describe("A To-do's Due Date, in days after it was made."),
  replies: z.array(z.strictObject({ by: slug.describe("Who replied."), text: z.string().min(1).max(LIMITS.text).describe("The reply."), afterDays: days.optional().describe("Days after the thread was made.") })).max(LIMITS.historyReplies).optional().describe("Replies, oldest first."),
  done: z.boolean().optional().describe("Closed (a To-do done, a question settled). Default false: still open."),
});

/** What happened here before, as records only: nothing in it is sent, and the same file gives the same history. */
export const HistorySchema = z.strictObject({
  prompts: z.array(HistoryPromptSchema).max(LIMITS.historyItems).optional().describe("Prompts asked and answered."),
  approvals: z.array(HistoryApprovalSchema).max(LIMITS.historyItems).optional().describe("Approvals asked and decided."),
  threads: z.array(HistoryThreadSchema).max(LIMITS.historyItems).optional().describe("Questions and To-dos with their replies."),
});

/** One Workspace of the Organisation. */
export const WorkspaceSchema = z.strictObject({
  slug: slug.min(2).describe("The Workspace's short name in the file; Offers and Shares refer to it."),
  name: name.describe("The Workspace's name."),
  industry: oneOf(INDUSTRY_KEYS).optional().describe("Default other."),
  country: oneOf(COUNTRY_CODES).optional().describe("Default US."),
  currency: oneOf(CURRENCIES).optional().describe("Default USD."),
  numberStyle: oneOf(NUMBER_STYLES).optional().describe("Default 1,234.5."),
  timeZone: z.string().min(1).max(40).optional().describe("An IANA time zone such as Europe/Berlin. Default UTC."),
  yearStart: z.number().int().min(1).max(12).optional().describe("The month the year starts in. Default 1."),
  theme: name.optional().describe("The name of one of this file's Themes, or a standard Theme. Default ziffr-light."),
  people: z.array(PersonSchema).max(LIMITS.peoplePerWorkspace).optional().describe("Default: a generated cast with plain role names."),
  groups: z.array(GroupSchema).max(LIMITS.groupsPerWorkspace).optional().describe("Groups of people that Shares may name."),
  metrics: z.array(MetricSchema).min(1).max(LIMITS.metricsPerWorkspace).describe("The Workspace's Metrics."),
  dashboards: z.array(DashboardSchema).max(LIMITS.dashboardsPerWorkspace).optional().describe("Dashboards."),
  decks: z.array(DeckSchema).max(LIMITS.decksPerWorkspace).optional().describe("Decks."),
  shares: z.array(ShareSchema).max(LIMITS.sharesPerWorkspace).optional().describe("Who sees what. Leave it out and everything is shared as viewer with every person of `people` except its owner; write `[]` to share nothing."),
  offers: z.array(OfferSchema).max(LIMITS.offersPerWorkspace).optional().describe("Metrics this Workspace offers to others of the Organisation."),
  acceptsOffers: z.boolean().optional().describe("Whether this Workspace takes Offers from the others. Default false."),
  connectors: z.array(ConnectorSchema).max(LIMITS.connectorsPerWorkspace).optional().describe("Connections a person must make by hand afterwards. Intent only: nothing is built or connected."),
  packs: z.array(PackInstallSchema).max(LIMITS.packsPerWorkspace).optional().describe("Packs of Ziffr's own to install, as a person would from the Packs page."),
  feeds: z.array(FeedSchema).max(LIMITS.feedsPerWorkspace).optional().describe("Simulated Feeds: configured, with no key; nothing can post to them."),
  workflows: z.array(WorkflowSchema).max(LIMITS.workflowsPerWorkspace).optional().describe("Workflows made-up people follow. Nothing is started: no Approval, no message."),
  standIns: z.array(StandInSchema).max(LIMITS.standInsPerWorkspace).optional().describe("Stand-ins covering a submitter who is away."),
  alerts: z.array(AlertSchema).max(LIMITS.alertsPerWorkspace).optional().describe("Alerts on Metrics. Anything they would send stays in the Outbox."),
  history: HistorySchema.optional().describe("What happened before, as records."),
});

/** One entry of a loop's list: a slug, a name and any traits the template may use as `{company.trait}`. */
export const LoopItemSchema = z.looseObject({ slug: slug.min(2).describe("The new Workspace's slug, usable as {as.slug}."), name: name.describe("The new Workspace's name, usable as {as.name}.") });

/** A loop: "for each company in this list, make a Workspace like this". The template is checked after the list is applied. */
export const LoopSchema = z.strictObject({
  forEach: z.strictObject({
    as: slug.describe("The word the template uses for one entry, as in {company.name}."),
    in: z.array(LoopItemSchema).min(1).max(LIMITS.loopItems).describe("One entry per Workspace. Traits (text, numbers, true or false, or objects of those) are free."),
  }),
  workspace: z.record(z.string(), z.unknown()).describe("A Workspace (see Workspace) whose text may hold {as.trait} placeholders; checked after the list is applied."),
});

/** Who made the file and under what licence: plain words for people, ignored by the Runner (it changes nothing that is built). */
export const MetaSchema = z.strictObject({
  name: z.string().min(1).max(LIMITS.name).optional().describe("What this file is called, for people."),
  version: z.string().min(1).max(32).optional().describe("Your own version of the file, such as 1.2. Any scheme; only a label."),
  label: z.string().min(1).max(LIMITS.name).optional().describe("A short name for this state of the file, such as Orion fund, second round. Shown next to the commit; changes nothing that is built."),
  author: z.string().min(1).max(LIMITS.name).optional().describe("Who wrote it: a person or a firm."),
  licence: z.string().min(1).max(LIMITS.name).optional().describe("The licence of this file, such as Proprietary or CC-BY-4.0. The file is the author's own."),
  note: z.string().min(1).max(LIMITS.text).optional().describe("A word to whoever opens the file."),
  tour: z.array(z.strictObject({ title: z.string().min(1).max(LIMITS.name).describe("The step's heading, such as Open the Group dashboard."), text: z.string().min(1).max(LIMITS.text).describe("What to do and what to notice, in plain words.") })).min(5).max(8).optional().describe("The guided tour of the handover document: 5 to 8 steps written for the customer. Printed by `showcase handover`; never put sales intent in it."),
});

/** A requirement id of the brief: R1, R2, ... Never reused. */
const requirementId = z.string().regex(/^R[1-9][0-9]{0,2}$/, "a requirement number such as R1");
/** An open question id of the brief: O1, O2, ... Never reused. */
const openQuestionId = z.string().regex(/^O[1-9][0-9]{0,2}$/, "an open question number such as O1");
/** A place in the file, written as the check writes it: `workspaces[0].metrics[2]`. Letters and digits only, so it can name no inherited key. */
export const COVERAGE_PATH = /^[a-z][A-Za-z0-9]{0,39}(\[[0-9]{1,4}\]|\.[a-z][A-Za-z0-9]{0,39})*$/;

/** What the brief says must be so (spec 0098 coverage rule): confirmed by the person, then covered by the file or named as a gap. */
export const RequirementSchema = z.strictObject({
  id: requirementId.describe("R1, R2, ...: its number in the brief, never reused."),
  text: z.string().min(1).max(LIMITS.text).describe("What must be so, in one plain sentence the person confirmed."),
  level: oneOf(REQUIREMENT_LEVELS).describe("must, should or nice."),
  topic: slug.optional().describe("The brief topic it came from, such as arrival or alerts."),
});

/** What the brief could not settle: it never blocks the file, and it names the guess used meanwhile. */
export const OpenQuestionSchema = z.strictObject({
  id: openQuestionId.describe("O1, O2, ...: its number in the brief, never reused."),
  text: z.string().min(1).max(LIMITS.text).describe("The question that is still open."),
  reason: oneOf(OPEN_REASONS).describe("Why it is open: unclear, postponed, waiting-on-someone or decided-later."),
  owner: name.optional().describe("Who must answer it, a person or a role."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a day as YYYY-MM-DD").optional().describe("By when it is to be answered."),
  assumption: z.string().min(1).max(LIMITS.text).optional().describe("The guess the file uses until it is answered. A guess, never a fact."),
  topic: slug.optional().describe("The brief topic it came from."),
});

/** One line of the coverage map: where in the file a requirement or an open question is built, or why it cannot be. */
export const CoverageSchema = z.strictObject({
  ref: z.string().regex(/^[RO][1-9][0-9]{0,2}$/, "R1 or O1: a requirement or an open question of this brief").describe("The requirement (R1) or open question (O1) this line covers."),
  results: z.array(z.string().regex(COVERAGE_PATH, "a place in the file such as workspaces[0].metrics[2]").max(LIMITS.coveragePath)).min(1).max(LIMITS.coverageResults).optional().describe("Where in the file it is built: places such as workspaces[0].metrics[2]. Each must exist."),
  gap: z.string().min(1).max(LIMITS.text).optional().describe("Instead of results: what the format cannot express yet, and why. Named, never hidden."),
});

/** The brief as the file carries it: version 1, numbered requirements, numbered open questions and the coverage map. Ignored by the Runner. */
export const BriefSchema = z.strictObject({
  version: z.literal(1).describe("The version of this block; 1."),
  requirements: z.array(RequirementSchema).max(LIMITS.requirements).optional().describe("The numbered requirements the person confirmed."),
  openQuestions: z.array(OpenQuestionSchema).max(LIMITS.openQuestions).optional().describe("The numbered open questions, each with the guess used meanwhile."),
  coverage: z.array(CoverageSchema).max(LIMITS.coverage).optional().describe("The coverage map: every requirement has a line with results or a named gap; an open question has one naming its assumption."),
});

/** What the interview proposed (GLOSSARY: Showcase File), kept beside what was built so the two can be compared. No names of
 * companies or people; the handover document never prints it. */
export const ProposalSchema = z.strictObject({
  industry: oneOf(INDUSTRY_KEYS).describe("The industry the proposal was made for."),
  useType: oneOf(USE_TYPES).describe("What the Showcase is for."),
  kpis: z.array(z.strictObject({
    n: z.number().int().min(1).max(999).describe("The reference number; never reused. A Metric built from it names it in `proposed`."),
    name: name.describe("The name as proposed, without company or people names."),
    unit: oneOf(UNITS).describe("The unit as proposed."),
    polarity: oneOf(POLARITIES).describe("Whether higher, lower or a target is good."),
  })).min(1).max(LIMITS.proposed).describe("The key numbers you proposed, including those the person dropped or changed."),
});

/** The whole file: `showcase.json`. */
export const ShowcaseFileSchema = z.strictObject({
  format: z.literal(SHOWCASE_FORMAT).describe("Always ziffr.showcase/1."),
  meta: MetaSchema.optional().describe("Who made the file, its version and licence. The Runner ignores it; `explain`, `run` and `doctor` print it."),
  brief: BriefSchema.optional().describe("The confirmed requirements and open questions of the brief, and where the file covers each. The Runner ignores it; `check` refuses a requirement the map leaves uncovered."),
  proposal: ProposalSchema.optional().describe("The key numbers the interview proposed, each with a number. The handover document never prints it."),
  mode: z.literal("showcase").optional().describe("Only showcase (made-up people and numbers) exists for now."),
  organisation: z.strictObject({ name: name.describe("The made-up Organisation's name.") }).describe("The one Organisation whose Workspaces the file makes."),
  themes: z.array(ThemeSchema).max(LIMITS.themes).optional().describe("Looks that Workspaces may use."),
  workspaces: z.array(z.union([WorkspaceSchema, LoopSchema])).min(1).max(LIMITS.workspaces).describe("The Workspaces, each written out or made by a loop."),
});

/** The file once loops are applied: only Workspaces. */
export const ExpandedFileSchema = ShowcaseFileSchema.extend({ workspaces: z.array(WorkspaceSchema).min(1) });

/** A Showcase File as written. */
export type ShowcaseFile = z.infer<typeof ShowcaseFileSchema>;
/** One Workspace of a file. */
export type ShowcaseWorkspace = z.infer<typeof WorkspaceSchema>;
/** One Metric of a Workspace. */
export type ShowcaseMetric = z.infer<typeof MetricSchema>;
/** One Workflow of a Workspace. */
/** A simulated Feed of a Workspace in a file. */
export type ShowcaseFeed =z.infer<typeof FeedSchema>;
/**
 *
 */
export type ShowcaseWorkflow = z.infer<typeof WorkflowSchema>;
/** One Stand-in of a Workspace. */
export type ShowcaseStandIn = z.infer<typeof StandInSchema>;
/** One Alert of a Workspace. */
export type ShowcaseAlert = z.infer<typeof AlertSchema>;
/** The history of a Workspace. */
export type ShowcaseHistory = z.infer<typeof HistorySchema>;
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
