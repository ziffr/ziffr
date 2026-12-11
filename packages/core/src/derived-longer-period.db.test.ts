// A Derived Metric over a longer period against the real database (spec 0108; GLOSSARY: Derived Metric): made by a person
// from Metrics they see, refused for a shorter period, and its weekly values read through the workspace's series.
import { afterEach, describe, expect, it } from "vitest";
import { createDerivedMetric } from "./derived-metrics";
import { getAllSeries } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("a Derived Metric counted by a longer period than its inputs", () => {
  it("is made for a week from daily Metrics, worked out from the days of each week, and refused the other way round", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("member");
    const as = w.actor(sara, "member");
    const mood = await w.metric(sara, { name: "Mood", slug: "mood", period: "day", aggregation: "average" });
    const made = await createDerivedMetric(as, { name: "Mood, weekly average", formula: "{mood}", period: "week" });
    expect(made.period).toBe("week");
    for (let i = 0; i < 7; i++) await w.value(mood.id, `2026-03-0${2 + i}`, i + 1);
    const { series } = await getAllSeries(w.id);
    expect(series["mood-weekly-average"]).toEqual([{ period: "2026-03-02", value: 4 }]);
    // A day cannot be made from weeks, and prev or change over a longer period is refused, in words.
    const weekly = await w.metric(sara, { name: "Sales", slug: "sales", period: "week", aggregation: "sum" });
    expect(weekly.id).toBeGreaterThan(0);
    await expect(createDerivedMetric(as, { name: "Sales per day", formula: "{sales}", period: "day" })).rejects.toThrow(/cannot be split into shorter periods/);
    await expect(createDerivedMetric(as, { name: "Mood change", formula: "change({mood})", period: "week" })).rejects.toThrow(/prev or change/);
  });
});
