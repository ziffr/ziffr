// The Edition of a good, a bad and a quiet month (GLOSSARY: Edition, Usual Change, Prominence, Placement; spec 0074),
// with the thirteen months of the owner's mock-up, and the rules on their own.
import { describe, expect, it } from "vitest";
import { buildEdition, changeOf, type Edition, type EditionMetric } from "./edition";
import { boundedRules, crossed, FRONT_PAGE_RULES, move, place, prominence, record, streak, usualChange } from "./edition-rules";
import { writeEnglish, type EditionWriting } from "./edition-words";
import { shiftPeriod } from "./periods";

type Row = {
  name: string;
  format: "number" | "currency" | "percent";
  decimals: number;
  unit: string;
  unit_position: "before" | "after";
  polarity: "higher" | "lower";
  target: number | null;
  asked: string;
  /** November 2025 to October 2026. */
  before: number[];
  /** November 2026: good, bad and quiet. */
  nov: [number | null, number | null, number | null];
};

const row = (name: string, format: Row["format"], decimals: number, unit: string, polarity: Row["polarity"], target: number | null, asked: string, before: number[], nov: Row["nov"]): Row =>
  ({ name, format, decimals, unit, unit_position: unit.startsWith("€") ? "before" : "after", polarity, target, asked, before, nov });

// In the dashboard's reading order.
const ROWS: Row[] = [
  row("Revenue", "currency", 1, "€", "higher", 170, "Maya Schmidt", [151.3, 158.9, 149.8, 152.4, 155.1, 158.6, 161.0, 166.2, 163.4, 159.7, 161.8, 163.9], [184.2, 152.1, 165.2]),
  row("New customers", "number", 0, "", "higher", 380, "Lena Okafor", [301, 340, 288, 297, 312, 322, 335, 351, 344, 338, 347, 349], [388, 341, 352]),
  row("Subscriptions", "number", 0, "", "higher", 1250, "Lena Okafor", [1012, 1034, 1051, 1069, 1090, 1108, 1131, 1149, 1170, 1188, 1207, 1224], [1246, 1201, 1243]),
  row("Churn", "percent", 1, "%", "lower", 3.5, "Lena Okafor", [3.4, 3.6, 3.3, 3.2, 3.4, 3.1, 3.0, 3.2, 3.3, 3.1, 3.0, 3.1], [2.6, 4.8, 3.0]),
  row("Average order", "currency", 2, "€", "higher", 32, "the Shop feed", [29.8, 31.2, 30.1, 30.4, 30.2, 30.9, 31.1, 30.8, 31.4, 31.2, 31.6, 31.5], [31.9, 31.0, 31.7]),
  row("Gross margin", "percent", 1, "%", "higher", 58, "Jonas Weber", [57.2, 56.1, 57.8, 58.1, 57.9, 58.4, 58.2, 57.6, 58.3, 58.6, 58.1, 58.4], [58.9, 56.2, 58.2]),
  row("Orders", "number", 0, "", "higher", null, "the Shop feed", [5080, 5410, 4960, 5010, 5120, 5190, 5240, 5390, 5300, 5210, 5260, 5310], [5480, 5150, 5440]),
  row("Wholesale accounts", "number", 0, "", "higher", 45, "Tomás Ruiz", [38, 38, 39, 40, 40, 41, 41, 42, 42, 43, 43, 44], [44, 43, 44]),
  row("Cash balance", "currency", 1, "€", "higher", null, "Maya Schmidt", [198.4, 204.1, 187.2, 191.8, 196.0, 201.3, 205.9, 209.4, 207.7, 206.1, 210.8, 212.4], [null, null, null]),
  row("Delivery time", "number", 1, "days", "lower", 3.0, "Tomás Ruiz", [2.8, 3.1, 2.9, 2.7, 2.8, 2.6, 2.7, 2.6, 2.8, 2.7, 2.6, 2.7], [3.1, 2.8, 2.6]),
  row("Customer rating", "number", 1, "", "higher", 4.5, "the Shop feed", [4.5, 4.4, 4.5, 4.6, 4.5, 4.6, 4.6, 4.5, 4.6, 4.6, 4.7, 4.6], [4.7, 4.5, 4.6]),
  row("Coffee waste", "number", 0, "kg", "lower", 120, "Tomás Ruiz", [131, 142, 128, 124, 126, 119, 121, 117, 122, 118, 116, 119], [112, 121, 118]),
];

const NOVEMBER = "2026-11-01";
const periodOf = (i: number) => shiftPeriod(NOVEMBER, "month", i - 12);

function month(which: 0 | 1 | 2): EditionMetric[] {
  return ROWS.map((r, i) => ({
    metric: {
      id: i + 1, name: r.name, period: "month", format: r.format, decimals: r.decimals, archived_at: null,
      polarity: r.polarity, target_min: r.polarity === "higher" ? r.target : null, target_max: r.polarity === "lower" ? r.target : null,
    },
    points: [...r.before, r.nov[which]].flatMap((value, at) => (value === null ? [] : [{ period: periodOf(at), value }])),
    asked: [r.asked],
  }));
}

const writing: EditionWriting = {
  metrics: ROWS.map((r, i) => ({ id: i + 1, name: r.name, format: r.format, decimals: r.decimals, unit: r.unit, unit_position: r.unit_position })),
  numberStyle: "1,234.5",
  yearStart: 1,
};
const say = (s: Parameters<typeof writeEnglish>[0]) => writeEnglish(s, writing);
const name = (id: number) => ROWS[id - 1].name;
const names = (es: { metric: number }[]) => es.map((e) => name(e.metric));
const scores = (es: Edition["table"] | Edition["briefs"]) => es.map((e) => `${name(e.metric)} ${e.score?.prominence}`);
const words = (e: Edition) => ({
  lead: e.lead ? [say(e.lead.headline!), ...e.lead.sentences.map(say)] : [],
  stories: e.stories.map((s) => [say(s.headline!), ...s.sentences.map(say)]),
  briefs: e.briefs.map((b) => say(b.headline!)),
  quiet: e.quiet.map(say),
});

describe("the Edition of a good month", () => {
  const e = buildEdition(month(0), FRONT_PAGE_RULES);

  it("is of November, with Revenue leading as a banner", () => {
    expect([e.period, e.span, e.banner]).toEqual([NOVEMBER, "month", true]);
    expect(scores([e.lead!])).toEqual(["Revenue 8.3"]);
    expect(e.lead!.score).toMatchObject({ record: "highest", crossed: true, side: "on", previousSide: "below", streak: { direction: "rise", count: 3 } });
    expect(e.lead!.score.usualChange).toBeCloseTo(2.8);
  });

  it("places every other Metric", () => {
    expect(scores(e.stories)).toEqual(["Delivery time 5", "New customers 4.9", "Churn 2.5"]);
    expect(scores(e.briefs)).toEqual(["Orders 1.9", "Coffee waste 1.8", "Average order 1.3", "Subscriptions 1.2"]);
    expect(scores(e.table)).toEqual(["Gross margin 1", "Wholesale accounts 0", "Customer rating 1"]);
    expect(e.awaited).toEqual([{ metric: 9, placement: "awaited", asked: ["Maya Schmidt"] }]);
    expect(e.quiet).toEqual([]);
  });

  it("writes its sentences", () => {
    expect(words(e)).toMatchInlineSnapshot(`
      {
        "briefs": [
          "Orders rose 3.2 % to 5,480",
          "Coffee waste fell 5.9 % to 112 kg",
          "Average order rose 1.3 % to €31.90",
          "Subscriptions rose 1.8 % to 1,246",
        ],
        "lead": [
          "Revenue rose 12.4 % to €184.2, the highest in 13 months",
          "That is €20.3 more than October’s €163.9.",
          "It is €14.2 above its target of €170.0. October was below it.",
          "In November 2025 it was €151.3.",
          "It has risen three months running.",
        ],
        "quiet": [],
        "stories": [
          [
            "Delivery time rose 14.8 % to 3.1 days, over its limit of 3.0 days",
            "That is 0.4 days more than October’s 2.7 days.",
            "It is 0.1 days over its limit of 3.0 days. October was under it.",
          ],
          [
            "New customers rose 11.2 % to 388, the highest in 13 months",
            "That is 39 more than October’s 349.",
            "It is 8 above its target of 380. October was below it.",
          ],
          [
            "Churn fell 0.5 points to 2.6 %, the lowest in 13 months",
            "That is 0.5 points less than October’s 3.1 %.",
            "It is 0.9 points under its limit of 3.5 %.",
          ],
        ],
      }
    `);
  });
});

describe("the Edition of a bad month", () => {
  const e = buildEdition(month(1), FRONT_PAGE_RULES);

  it("places the Metrics", () => {
    expect(e.banner).toBe(true);
    expect(scores([e.lead!])).toEqual(["Churn 9.5"]);
    expect(scores(e.stories)).toEqual(["Gross margin 5.4", "Revenue 4.2"]);
    expect(scores(e.briefs)).toEqual(["Orders 1.8", "Average order 1.7", "Coffee waste 1.5", "Subscriptions 1.3"]);
    expect(scores(e.table)).toEqual(["New customers 0.8", "Wholesale accounts 1", "Delivery time 1", "Customer rating 1"]);
    expect(names(e.awaited)).toEqual(["Cash balance"]);
  });

  it("writes its sentences", () => {
    expect(words(e)).toMatchInlineSnapshot(`
      {
        "briefs": [
          "Orders fell 3.0 % to 5,150",
          "Average order fell 1.6 % to €31.00",
          "Coffee waste rose 1.7 % to 121 kg",
          "Subscriptions fell 1.9 % to 1,201",
        ],
        "lead": [
          "Churn rose 1.7 points to 4.8 %, the highest in 13 months",
          "That is 1.7 points more than October’s 3.1 %.",
          "It is 1.3 points over its limit of 3.5 %. October was under it.",
          "In November 2025 it was 3.4 %.",
        ],
        "quiet": [],
        "stories": [
          [
            "Gross margin fell 2.2 points to 56.2 %, below its target of 58.0 %",
            "That is 2.2 points less than October’s 58.4 %.",
            "It is 1.8 points below its target of 58.0 %. October was above it.",
          ],
          [
            "Revenue fell 7.2 % to €152.1",
            "That is €11.8 less than October’s €163.9.",
            "It is €17.9 below its target of €170.0.",
          ],
        ],
      }
    `);
  });
});

describe("the Edition of a quiet month", () => {
  const e = buildEdition(month(2), FRONT_PAGE_RULES);

  it("has no lead and no stories", () => {
    expect([e.lead, e.banner, e.stories]).toEqual([null, false, []]);
    expect(scores(e.briefs)).toEqual(["Orders 1.4", "Subscriptions 1.1"]);
    expect(names(e.table)).toEqual(["Revenue", "New customers", "Churn", "Average order", "Gross margin", "Wholesale accounts", "Delivery time", "Customer rating", "Coffee waste"]);
    expect(names(e.awaited)).toEqual(["Cash balance"]);
  });

  it("writes the quiet page", () => {
    expect(words(e)).toMatchInlineSnapshot(`
      {
        "briefs": [
          "Orders rose 2.4 % to 5,440",
          "Subscriptions rose 1.6 % to 1,243",
        ],
        "lead": [],
        "quiet": [
          "A quiet November: no number moved unusually",
          "The largest move was Orders, which rose 2.4 % to 5,440. That is 1.4 times its usual monthly change.",
          "5 of the 10 numbers with a target are on the right side of it; in October it was the same five.",
          "One value is still to come.",
        ],
        "stories": [],
      }
    `);
  });
});

describe("what an Edition leaves unscored", () => {
  const [revenue, customers] = month(0);

  it("does not score a value awaiting Approval, and drops one from the history", () => {
    const e = buildEdition([{ ...revenue, unapproved: [NOVEMBER] }, { ...customers, unapproved: ["2026-10-01"] }], FRONT_PAGE_RULES);
    expect(e.table).toMatchObject([{ metric: 1, notScored: { reason: "notApproved" } }, { metric: 2, notScored: { reason: "noPreviousValue" } }]);
    expect([e.lead, e.briefs]).toEqual([null, []]);
  });

  it("needs minHistory values before the period", () => {
    const short = (n: number) => buildEdition([{ ...revenue, points: revenue.points.slice(-n - 1) }], FRONT_PAGE_RULES);
    expect(short(5).table).toMatchObject([{ notScored: { reason: "tooLittleHistory" } }]);
    expect(short(6).lead).not.toBeNull();
  });

  it("leaves another Period to the table and steps back with the dateline", () => {
    const weekly: EditionMetric = { ...customers, metric: { ...customers.metric, period: "week" }, points: [{ period: "2026-11-23", value: 90 }, { period: "2026-12-07", value: 95 }] };
    const e = buildEdition([weekly, revenue, month(0)[2]], FRONT_PAGE_RULES, "2026-10-01");
    expect(e.span).toBe("month");
    expect(e.periods[0]).toBe(NOVEMBER);
    expect(e.table.find((t) => t.metric === 2)).toMatchObject({ period: null, notScored: { reason: "otherPeriod", period: "week" } });
    expect([e.lead, ...e.stories, ...e.briefs, ...e.table].find((x) => x?.metric === 1)).toMatchObject({ period: "2026-10-01" });
  });

  it("awaits a Metric without a value, unless it is archived", () => {
    const empty = { ...customers, points: [] };
    const archived = { ...empty, metric: { ...empty.metric, id: 3, archived_at: "2026-10-02T00:00:00Z" } };
    const e = buildEdition([revenue, empty, archived], FRONT_PAGE_RULES);
    expect(names(e.awaited)).toEqual(["New customers"]);
    expect(e.table).toMatchObject([{ metric: 3, notScored: { reason: "archived" } }]);
  });

  it("is empty for a dashboard without a value", () => {
    expect(buildEdition([], FRONT_PAGE_RULES)).toMatchObject({ period: null, span: null, periods: [], lead: null, quiet: [] });
  });
});

describe("the rules", () => {
  it("takes the median of the changes before the period, never the period's own", () => {
    expect(usualChange([100, 10, 11, 13, 16], 4)).toBe(2);
    expect(usualChange([100, 10, 11, 13], 3)).toBe(1.5);
    expect(usualChange([100, 10, undefined, 13], 3)).toBeNull();
  });

  it("caps a Move, and counts any change as the cap where the Usual Change is 0", () => {
    expect(move(-30, 2, 10)).toBe(10);
    expect(move(-6, 2, 10)).toBe(3);
    expect(move(0.1, 0, 10)).toBe(10);
    expect(move(0, 0, 10)).toBe(0);
  });

  it("knows Crossed, Record and Streak", () => {
    expect([crossed("below", "on"), crossed("on", "on"), crossed(null, "on")]).toEqual([true, false, false]);
    expect([record([5, 4, 3], 3), record([2, 4, 3], 3), record([4, 4, 3], 3), record([5, 4], 3), record([5, 4, undefined], 3)]).toEqual(["highest", "lowest", null, null, null]);
    expect(streak([5, 4, 3, 3, 1], 12)).toEqual({ direction: "rise", count: 2 });
    expect(streak([3, 3, 1], 12)).toEqual({ direction: null, count: 0 });
  });

  it("weighs and rounds the Prominence", () => {
    const rules = { weights: { move: 1, crossedTarget: 2, record: 0.5, streak: 0.5 }, streakMin: 3 };
    expect(prominence({ move: 0.25, crossed: true, record: true, streak: 3 }, rules)).toBe(3.3);
    expect(prominence({ move: 0, crossed: false, record: false, streak: 2 }, rules)).toBe(0);
  });

  it("gives no more stories and briefs than the rules allow, ties in reading order", () => {
    const rules = { ...FRONT_PAGE_RULES, stories: { min: 2, max: 1 }, briefs: { above: 1, max: 1 } };
    const placed = place([2, 5, 5, 3, 1].map((p, at) => ({ at, prominence: p })), rules);
    expect(placed.map((p) => `${p.item.at} ${p.placement}`)).toEqual(["1 lead", "2 story", "3 brief", "0 table", "4 table"]);
  });

  it("writes a change as points, units or percent", () => {
    expect(changeOf({ format: "percent", decimals: 1 }, 4.8, 3.1, "percent")).toEqual({ kind: "points", amount: 1.7 });
    expect(changeOf({ format: "number", decimals: 0 }, 44, 43, "auto")).toEqual({ kind: "units", amount: 1 });
    expect(changeOf({ format: "number", decimals: 0 }, 101, 99, "auto").kind).toBe("percent");
    expect(changeOf({ format: "number", decimals: 0 }, 44, 43, "percent").kind).toBe("percent");
    expect(changeOf({ format: "currency", decimals: 2 }, 5, 0, "auto")).toEqual({ kind: "units", amount: 5 });
  });

  it("writes ceilings, ranges, streaks and plurals", () => {
    const at = (q: Extract<Parameters<typeof say>[0], { pattern: "headline" }>["qualifier"]) => say({ pattern: "headline", metric: 4, direction: "held", change: null, value: 3, qualifier: q });
    expect(at({ pattern: "crossedTarget", side: "on", target: { min: null, max: 3.5 } })).toBe("Churn held at 3.0 %, back under its limit of 3.5 %");
    expect(at({ pattern: "crossedTarget", side: "above", target: { min: 1, max: 2 } })).toBe("Churn held at 3.0 %, above its target range of 1.0 % to 2.0 %");
    expect(at({ pattern: "streak", direction: "fall", count: 4 })).toBe("Churn held at 3.0 %, the fourth fall in a row");
    expect(at({ pattern: "streak", direction: "rise", count: 22 })).toBe("Churn held at 3.0 %, the 22nd rise in a row");
    expect(say({ pattern: "quietAwaited", count: 2 })).toBe("Two values are still to come.");
    expect(say({ pattern: "quietTargets", on: 1, of: 1, before: 0, sameOnes: false, previousPeriod: "2026-10-01", period: "month" })).toBe("1 of the 1 number with a target is on the right side of it; in October none was.");
  });

  it("holds every number of the rules to its bounds", () => {
    expect(boundedRules(FRONT_PAGE_RULES)).toEqual(FRONT_PAGE_RULES);
    expect(boundedRules({ ...FRONT_PAGE_RULES, banner: { min: null } }).banner.min).toBeNull();
    const huge = boundedRules({ ...FRONT_PAGE_RULES, history: 1e9, minHistory: 1e9, recordSpan: 1e9, stories: { min: 2, max: 1e9 }, story: { chart: "bars", sentences: 1e9 }, briefs: { above: 1, max: 1e9 } });
    expect([huge.history, huge.minHistory, huge.recordSpan, huge.stories.max, huge.story.sentences, huge.briefs.max]).toEqual([120, 120, 120, 20, 20, 20]);
    const low = boundedRules({ ...FRONT_PAGE_RULES, history: -1, minHistory: 0, recordSpan: 2.5, stories: { min: 2, max: -1 } });
    expect([low.history, low.minHistory, low.recordSpan, low.stories.max]).toEqual([1, 1, 2, 0]);
    // No number at all, in every place one stands.
    const none = (v: unknown): unknown => (typeof v === "number" ? NaN : Array.isArray(v) || typeof v !== "object" || v === null ? v : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, none(x)])));
    expect(boundedRules(none(FRONT_PAGE_RULES) as typeof FRONT_PAGE_RULES)).toEqual(FRONT_PAGE_RULES);
    expect(boundedRules({ ...FRONT_PAGE_RULES, cap: Infinity, history: "9" as unknown as number })).toEqual(FRONT_PAGE_RULES);
    expect(() => buildEdition(month(0), boundedRules({ ...FRONT_PAGE_RULES, history: NaN }))).not.toThrow();
  });
});
