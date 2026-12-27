// The closed lists a Showcase File may name (GLOSSARY: Showcase File; spec 0098 A3). One place, so the types, the JSON
// Schema, `check` and `showcase vocabulary` all say the same. Lists that Ziffr already owns (periods, fonts, industries,
// countries) are taken from @ziffr/pack, which Ziffr's own tests hold to the app's lists.
import { PACK_CATALOG } from "./catalog.generated.js";
import { COUNTRIES, FONT_IDS, INDUSTRIES, TEMPLATE_VIEWS } from "./lists.generated.js";

/** The format this kit reads and writes. */
export const SHOWCASE_FORMAT = "ziffr.showcase/1";
/** The most Workspaces a file may list (Installation Setting of the Showcase Installation, spec 0098): the default. */
export const WORKSPACE_LIMIT = 50;

/** How a number moves over time: the shape a seeded generator draws (spec 0098 A2). */
export const SHAPES = ["steady-growth", "fast-growth", "seasonal", "volatile", "flat", "declining", "recovering"] as const;
/** One of SHAPES. */
export type Shape = (typeof SHAPES)[number];
/** What each shape means, for the vocabulary and the guide. */
export const SHAPE_MEANING: Record<Shape, string> = {
  "steady-growth": "rises a little every period",
  "fast-growth": "rises quickly, faster towards the end",
  seasonal: "rises and falls with the year, with a small rise overall",
  volatile: "jumps up and down with no clear direction",
  flat: "stays near one level",
  declining: "falls period by period",
  recovering: "fell, then turns and rises again over the last third",
};

/** How often a Metric has a value. */
export const PERIODS = ["day", "week", "month", "quarter", "year"] as const;
/** How values combine over longer periods. */
export const AGGREGATIONS = ["sum", "average", "last", "none"] as const;
/** Whether higher, lower or a range of values is good. */
export const POLARITIES = ["higher", "lower", "target"] as const;
/** What kind of number a declared Metric counts. */
export const UNITS = ["number", "currency", "percent", "days", "months", "hours", "multiple", "people"] as const;
/** The Workspace Roles a made-up person may have. */
export const ROLES = ["owner", "admin", "member", "guest"] as const;
/** The channels a value may arrive by (the app's `source` of a value; a spreadsheet is `import`; WhatsApp is not here, the app stores no such value yet). */
export const SOURCES = ["slack", "mail", "web_form", "api", "telegram", "teams", "import"] as const;
/** The channels a Prompt may have been answered by in the history (the app's `prompts.answered_source`, no `import`). */
export const ANSWER_SOURCES = ["slack", "mail", "web_form", "api", "telegram", "teams"] as const;
/** Ready-made Workflows a file may choose (widening B). */
export const WORKFLOW_TEMPLATES = ["reminders", "approval", "monthly-close"] as const;
/** What each Workflow template is, for the vocabulary and the guide. */
export const WORKFLOW_TEMPLATE_MEANING: Record<(typeof WORKFLOW_TEMPLATES)[number], string> = {
  reminders: "a reminder two days before the Due Date, then the Stand-in and the Owner are asked, and the value is published",
  approval: "the value waits for the Approvers, then is published",
  "monthly-close": "a reminder, escalations, a check of unusual values, Approval, then publishing and locking the period",
};
/** The kinds of Alert condition a file may name (the app's own kinds). */
export const ALERT_KINDS = ["at_or_above", "below", "share_of_target", "changed_more", "missing_after_due"] as const;
/** How an Alert reaches the person it tells. Nothing is sent from a Showcase: the message waits in the Outbox. */
export const ALERT_DELIVERIES = ["usual", "email", "slack", "teams", "telegram"] as const;
/** When a Workflow would ask on its own, as intent only: stored, never started in a Showcase. */
export const ASKING_DAYS = ["every-day", "weekdays", "monday", "friday", "month-end"] as const;
/** How an Approval of the history went. */
export const APPROVAL_OUTCOMES = ["approved", "sent-back", "waiting"] as const;
/** The role a Share gives: see, or see and fill in. */
export const SHARE_ROLES = ["viewer", "editor"] as const;
/** How a Workspace writes numbers. */
export const NUMBER_STYLES = ["1,234.5", "1.234,5", "1 234,5", "1'234.5"] as const;
/** The currencies a Workspace may use (ISO 4217). */
export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "CAD", "AUD", "NZD", "JPY", "SGD", "HKD", "AED", "ZAR", "BRL", "MXN", "INR"] as const;
/** The Views a declared widget may use. */
export const WIDGET_VIEWS = TEMPLATE_VIEWS.filter((v) => v !== "design" && v !== "section");
/** The Views that can draw an Offered Metric (spec 0100 decision 4): they need only name, unit, format, period, polarity, Target, final
 * series and Breakdown. The one list the checker uses and the app can share; "comparison" and a Story's panels are not Views of a
 * declared widget here, so they are not named. */
export const OFFERED_WIDGET_VIEWS = ["number", "line", "bars", "gauge", "table", "progress", "slope", "heatmap", "pareto", "story"] as const;
/** The Themes Ziffr delivers, which a Showcase's Theme may start from. */
export const STANDARD_THEMES = ["ziffr-light", "ziffr-dark", "tokyo", "paris", "oslo", "print", "survey"] as const;
/** The Font Sets Ziffr delivers (three fonts at once). */
export const FONT_SETS = ["plex", "franklin", "inter", "editorial", "office", "classic", "survey", "front-page"] as const;
/** The five ways a Workspace may be reached or fed, named as intent only. */
export const CONNECTOR_KINDS = ["email", "slack", "teams", "spreadsheet-link", "crm-feed"] as const;
/** How often a Connector's Prompts or a Feed's values arrive. */
export const SCHEDULES = ["daily", "weekly", "monthly", "quarterly"] as const;
/** What a Showcase is for, as its interview found (the file's `proposal`). */
export const USE_TYPES = ["company-dashboard", "team-monitoring", "project", "personal", "portfolio", "other"] as const;
/** The industries a Workspace may name. */
export const INDUSTRY_KEYS: readonly string[] = INDUSTRIES;
/** The country codes (ISO 3166-1 alpha-2) a Workspace may name. */
export const COUNTRY_CODES: readonly string[] = COUNTRIES;
/** The fonts Ziffr ships. */
export const FONTS: readonly string[] = FONT_IDS;

/** The Packs a file may name, by id. */
export const PACK_IDS: string[] = Object.keys(PACK_CATALOG);
/** Every Metric Catalog key of any Pack, once. */
export const CATALOG_KEYS: string[] = [...new Set(Object.values(PACK_CATALOG).flatMap((p) => p.metrics))].sort();
/** Every Dashboard Template name of any Pack. */
export const DASHBOARD_TEMPLATES: string[] = [...new Set(Object.values(PACK_CATALOG).flatMap((p) => p.dashboards))].sort();
/** Every Deck Template name of any Pack. */
export const DECK_TEMPLATES: string[] = [...new Set(Object.values(PACK_CATALOG).flatMap((p) => p.decks))].sort();

/** Bounds a file is held to (rule 4 of AGENTS.md: a file is untrusted input). */
export const LIMITS = {
  fileBytes: 1_000_000,
  logoBytes: 150_000,
  name: 80,
  /** Most key numbers an interview's proposal lists. */
  proposed: 200,
  text: 280,
  formula: 400,
  workspaces: WORKSPACE_LIMIT,
  metricsPerWorkspace: 200,
  peoplePerWorkspace: 200,
  groupsPerWorkspace: 50,
  dashboardsPerWorkspace: 50,
  widgetsPerDashboard: 24,
  seriesPerWidget: 12,
  offeredPerDashboard: 60,
  offeredPerDeck: 20,
  decksPerWorkspace: 50,
  offersPerWorkspace: 200,
  /** Most offered numbers one calculated Metric reads, and most calculated Metrics over offered numbers a Workspace holds (spec 0104 decision 5; the core's own limits). */
  offeredInputsPerCalculated: 10,
  calculatedPerWorkspace: 200,
  sharesPerWorkspace: 5000,
  connectorsPerWorkspace: 10,
  packsPerWorkspace: 5,
  feedsPerWorkspace: 5,
  themes: 50,
  loopItems: WORKSPACE_LIMIT,
  periods: 120,
  magnitude: 1e12,
  totalMetrics: 5000,
  points: 120,
  tags: 12,
  tagLength: 30,
  otherNames: 10,
  otherNameLength: 60,
  totalParts: 50,
  submitters: 100,
  mix: 7,
  note: 280,
  workflowsPerWorkspace: 20,
  workflowSteps: 12,
  standInsPerWorkspace: 50,
  alertsPerWorkspace: 100,
  historyItems: 200,
  historyReplies: 20,
  historyReminders: 5,
  historyDays: 400,
  approvers: 3,
  requirements: 150,
  openQuestions: 100,
  coverage: 250,
  coverageResults: 10,
  coveragePath: 120,
} as const;

/** How much a requirement of the brief matters (spec 0098 coverage rule): must, should or nice. */
export const REQUIREMENT_LEVELS = ["must", "should", "nice"] as const;
/** Why a question of the brief is still open: it was unclear, postponed, waits on someone, or is decided later. */
export const OPEN_REASONS = ["unclear", "postponed", "waiting-on-someone", "decided-later"] as const;

/** Every closed list, by name, as `showcase vocabulary` prints it. */
export function vocabulary(): Record<string, readonly string[]> {
  return {
    "format": [SHOWCASE_FORMAT],
    "shapes": SHAPES,
    "periods": PERIODS,
    "aggregations": AGGREGATIONS,
    "polarities": POLARITIES,
    "units": UNITS,
    "roles": ROLES,
    "share roles": SHARE_ROLES,
    "number styles": NUMBER_STYLES,
    "currencies": CURRENCIES,
    "industries": INDUSTRY_KEYS,
    "countries": COUNTRY_CODES,
    "widget views": WIDGET_VIEWS,
    "views that can draw an offered Metric": OFFERED_WIDGET_VIEWS,
    "standard themes": STANDARD_THEMES,
    "font sets": FONT_SETS,
    "fonts": FONTS,
    "connector kinds": CONNECTOR_KINDS,
    "schedules": SCHEDULES,
    "packs": PACK_IDS,
    "metric catalog keys": CATALOG_KEYS,
    "dashboard templates": DASHBOARD_TEMPLATES,
    "deck templates": DECK_TEMPLATES,
    "workflow templates": WORKFLOW_TEMPLATES,
    "alert kinds": ALERT_KINDS,
    "alert deliveries": ALERT_DELIVERIES,
    "asking days": ASKING_DAYS,
    "answer channels": ANSWER_SOURCES,
    "approval outcomes": APPROVAL_OUTCOMES,
    "requirement levels": REQUIREMENT_LEVELS,
    "open question reasons": OPEN_REASONS,
  };
}
