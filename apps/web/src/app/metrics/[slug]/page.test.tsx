// What the Metric page hands on (GLOSSARY: Derived Metric, Share): for someone who sees a Derived Metric but not all the
// Metrics it is calculated from, nothing the page gives its parts holds the slug or the name of one they do not see.
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Metric } from "@ziffr/core/types";
import MetricPage from "./page";

const { SEEN, UNSEEN, DERIVED, points } = vi.hoisted(() => {
  const base = { owner_id: "o", formula: null, from_catalog_id: null, created_at: "2026-01-01", description: "", unit: "", unit_position: "after", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", target_min: null, target_max: null, sources: ["web_form"], aggregation: "sum", attainment_method: null };
  const metric = (over: Partial<Metric>) => ({ ...base, ...over }) as Metric;
  const SEEN = metric({ id: 1, slug: "seen-input", name: "Orders" });
  const UNSEEN = metric({ id: 2, slug: "unseen-input", name: "Payroll", aggregation: "none", target_min: 5 });
  const DERIVED = metric({ id: 3, slug: "result", name: "Result", formula: "target({unseen-input}) * 1234 - {seen-input}", aggregation: "none", sources: [] });
  const points = [{ period: "2026-01-01", value: 1 }, { period: "2026-02-01", value: 2 }, { period: "2026-03-01", value: 3 }];
  return { SEEN, UNSEEN, DERIVED, points };
});

// The page and its parts run on the server.
vi.mock("@ziffr/core/pinned-metrics", () => ({ isMetricPinned: async () => false, pinMetric: async () => {}, unpinMetric: async () => {} }));
// The pin actions also set a card's View, a Home module the page never calls.
vi.mock("@ziffr/core/home-key-numbers", () => ({ setPinView: async () => {} }));
vi.mock("server-only", () => ({}));
vi.mock("@ziffr/core/analyses-plan", () => ({ analysesPlanOf: async () => ({ analysesPaid: true, analysesBasic: true }) }));
// Modules the page's parts import make their database client as they load: an address nothing listens on, never called.
vi.hoisted(() => Object.assign(process.env, { SUPABASE_URL: "http://localhost:1", SUPABASE_SERVICE_ROLE_KEY: "none" }));
const getForecasts = vi.hoisted(() => vi.fn(async () => []));
vi.mock("@/lib/data", () => ({
  getForecasts, getForecastRows: async () => [],
  getAllSeries: async () => ({ metrics: [SEEN, UNSEEN, DERIVED], series: { "seen-input": points, "unseen-input": points, result: points }, targets: {}, condensed: {} }),
  getMetricSeries: async () => ({ metrics: [SEEN, UNSEEN, DERIVED], series: { "seen-input": points, "unseen-input": points, result: points }, targets: {}, condensed: {} }),
  getProfiles: async () => [], getYearStart: async () => 1, getToday: async () => "2026-03-15", getNumberStyle: async () => "1,234.5", getAttainmentMethod: async () => "ratio",
  getBreakdowns: async () => ({}), getLastValues: async () => [], getSeriesValues: async () => ({ targets: {}, projections: {} }),
}));
vi.mock("@/lib/access", () => ({
  visibleMetricIds: async () => new Set([1, 3]), readableActions: async () => [], visibleDashboards: async () => [], getRawShares: async () => [], getGroups: async () => [],
}));
vi.mock("@/lib/viewer", () => ({ viewerId: async () => "v", currentActor: async () => ({ personId: "v", workspaceId: "w", role: "member" }) }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => false }));
// No Starter Kit is locked here; the lock has its own database tests.
vi.mock("@ziffr/core/kit-lock", () => ({ KIT_LOCKED: "", lockedKitThings: async () => ({ metric: new Set(), dashboard: new Set(), deck: new Set(), workflow: new Set() }) }));
vi.mock("@/lib/demo-visit-action", () => ({ visitorsMayChangeDemo: async () => false }));
vi.mock("@/lib/count-view", () => ({ countView: async () => undefined }));
vi.mock("@ziffr/core/page-data", () => ({ metricExtras: async () => ({ tokens: [], workflows: [], workflowId: null, state: null, period: "2026-03-01", pending: [] }) }));
vi.mock("@ziffr/core/analysis-picker", () => ({ readyFor: async () => [] }));
vi.mock("@ziffr/core/access-keys", () => ({ submittingKeyNames: async () => ({}) }));
vi.mock("@ziffr/core/feeds", () => ({ feedChoices: async () => [], feedNames: async () => ({}), feedFiguresOfMetric: async () => ({}) }));
// Whether Teams is offered is read from the Installation Settings; there is no bot here.
vi.mock("@ziffr/core/teams-api", async (original) => ({ ...(await original()), teamsOffered: async () => false }));
vi.mock("@ziffr/core/what-works-here", () => ({ unreachableSources: async () => new Set() }));
vi.mock("@ziffr/core/ask-now", () => ({ canAskNow: async () => false }));
vi.mock("@ziffr/core/questions", () => ({ whoCanBeAsked: async (_actor: unknown, _metricId: number, ids: string[]) => ids }));
vi.mock("@ziffr/core/workspace-settings", () => ({ workspaceProfile: async () => ({ currency: "EUR" }) }));
vi.mock("@ziffr/core/archived-metrics", () => ({ canArchiveMetric: async () => false }));
vi.mock("@ziffr/core/record-own-value", () => ({ recordingOffer: async () => null }));
vi.mock("@ziffr/core/undo-offer", () => ({ undoOfferList: async () => ({ offers: [], more: 0, moreAtLeast: false }) }));
vi.mock("./alert-me", () => ({ alertMeData: async () => null }));
vi.mock("@ziffr/core/fill-in-offer", () => ({ fillInOffer: async () => null, guestStandIns: async () => [] }));
vi.mock("@ziffr/core/paste-values", () => ({ pastedValueIds: async () => [] }));
const canEditMetric = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@ziffr/core/metrics", () => ({ canEditMetric }));
const otherNamesOfMetrics = vi.hoisted(() => vi.fn(async (_actor: unknown, ids: number[]) => new Map(ids.map((id) => [id, ["Ergebnis"]]))));
vi.mock("@ziffr/core/submitted-names", () => ({ otherNamesOfMetrics }));
vi.mock("@ziffr/core/prompt-preview", () => ({ nextPromptWays: async () => ({}), askingStops: async () => ({ mine: [], people: [], nobody: false }) }));
vi.mock("@ziffr/core/metric-owner", () => ({ handOverChoices: async () => [] }));
vi.mock("@ziffr/core/feed-template-download", () => ({ feedTemplates: () => [] }));
vi.mock("@ziffr/core/who-submits", () => ({ submitterChoices: async () => [] }));
vi.mock("@ziffr/core/value-notes", () => ({ periodValueNotes: async () => null, currentValueNotes: async () => ({}), currentValueNotesOfMany: async () => ({}) }));
// The Offers section (spec 0088) asks the Installation gate and the database on the Settings tab; the gate is off here.
vi.mock("@ziffr/core/accepts-offers", () => ({ offersAreOn: async () => false }));
vi.mock("@ziffr/core/offers", () => ({ listOfferTargets: async () => [], listOffersOfMetric: async () => [] }));

/** Every string in what an element tree is given. A part that takes the resolver is worked out on the server (a function
 * cannot be handed to a browser), so what it takes stays there. */
function given(node: unknown, out: string[] = [], met = new Set<unknown>()): string[] {
  if (typeof node === "string") out.push(node);
  if (!node || typeof node !== "object" || met.has(node)) return out;
  met.add(node);
  if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    return typeof props.resolve === "function" ? out : given(props, out, met);
  }
  // Keys count as words too: a record may be keyed by a Metric's slug.
  if (node instanceof Map) for (const [k, v] of node) { given(k, out, met); given(v, out, met); }
  else if (node instanceof Set || Array.isArray(node)) for (const v of node) given(v, out, met);
  else for (const [k, v] of Object.entries(node)) { out.push(k); given(v, out, met); }
  return out;
}

describe("the Other names of a Metric", () => {
  it("show on the Settings tab for a viewer who may not edit, and are read on no other tab", async () => {
    const draw = (tab: string) => MetricPage({ params: Promise.resolve({ slug: "result" }), searchParams: Promise.resolve({ tab }) });
    canEditMetric.mockResolvedValue(false);
    otherNamesOfMetrics.mockClear();
    for (const tab of ["overview", "targets", "history"]) await draw(tab);
    expect(otherNamesOfMetrics).not.toHaveBeenCalled();
    expect(given(await draw("settings")).join("\n")).toContain("Ergebnis");
    expect(otherNamesOfMetrics).toHaveBeenCalledTimes(1);
    canEditMetric.mockResolvedValue(true);
  });
});

describe("the Metric page of a Derived Metric with an input the viewer does not see", () => {
  it.each(["overview", "targets", "history", "settings"])("hands its parts nothing that names it (%s tab)", async (tab) => {
    const page: ReactNode = await MetricPage({ params: Promise.resolve({ slug: "result" }), searchParams: Promise.resolve({ tab }) });
    const words = given(page).join("\n");
    // The page was drawn, with the Metric itself in it.
    expect(words).toContain("Result");
    expect(words).not.toMatch(/unseen-input|Payroll|1234/);
  });
});

describe("the Metric page of a Metric the viewer may not see", () => {
  // Issue #3390: it answers as for a Metric that does not exist, with no name and no hint that it is there.
  const open = (slug: string, tab?: string) => MetricPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ tab }) }).then(() => null, (e: unknown) => e as { digest?: string; message?: string });
  it.each([undefined, "targets", "history", "settings"])("is not found like a missing one (%s tab)", async (tab) => {
    getForecasts.mockClear();
    const unseen = await open("unseen-input", tab);
    const missing = await open("no-such-metric", tab);
    expect(unseen?.digest).toMatch(/404|NOT_FOUND/);
    expect(unseen?.digest).toBe(missing?.digest);
    expect(JSON.stringify(unseen)).not.toMatch(/Payroll/);
    expect(getForecasts).not.toHaveBeenCalled();
  });
});
