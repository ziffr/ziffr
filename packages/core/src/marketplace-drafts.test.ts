// The draft starter kits in packs/marketplace-drafts (GLOSSARY: Pack; spec 0105): not published, but checked, so a draft
// cannot rot. They pass the Pack check, hold the Metrics the Free and Small plans are counted on, and are read by Quick add.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";
import { checkPack } from "./pack";
import { repoFile } from "./test/repo-file";

const FREE_PLAN_METRICS = 10;
const DIR = "packs/marketplace-drafts/";
const files = readdirSync(repoFile(DIR)).filter((f) => f.endsWith(".pack.json"));
const load = (f: string) => {
  const res = checkPack(readFileSync(repoFile(DIR + f), "utf8"));
  if (!res.ok) throw new Error(`${f} does not pass the Pack check.`);
  return res.pack;
};
const kit = (id: string) => load(files.find((f) => f.startsWith(id))!);

const ctx: CaptureContext = { style: "1,234.5", today: "2026-12-12", languages: ["en"], yearStartOf: () => 1 };
const figures = (id: string): CaptureFigure[] =>
  (kit(id).contents.metrics ?? []).filter((m) => !("formula" in m.metric)).map((m, i) => ({
    id: i, name: m.metric.name, otherNames: [], unit: m.metric.unit ?? "", format: m.metric.valueFormat as CaptureFigure["format"],
    period: m.metric.period as CaptureFigure["period"], rule: m.metric.submissionRule as CaptureFigure["rule"],
  }));

describe("the draft starter kits", () => {
  it("are the four the spec names", () =>
    expect(files).toEqual([
      "daily-check-in-extras.pack.json", "daily-check-in.pack.json", "project-budget-wedding.pack.json", "spending-month-by-month.pack.json",
    ]));

  it.each(files)("%s passes the Pack check, is not published and says it is private", (f) => {
    const pack = load(f);
    expect(pack.id.startsWith("unpublished/")).toBe(true);
    expect(pack.summary).toContain("Private to you");
  });

  it("holds 3, 10, 10 and 10 Metrics: the Free plan holds one big kit, a larger plan more", () => {
    const counts = files.map((f) => load(f).contents.metrics?.length);
    expect(counts).toEqual([3, 10, 10, 10]);
    expect(Math.max(...(counts as number[]))).toBeLessThanOrEqual(FREE_PLAN_METRICS);
    expect((counts as number[]).reduce((a, b) => a + b, 0)).toBeGreaterThan(FREE_PLAN_METRICS);
  });

  it("the default Daily check-in is five daily Metrics and their five weekly averages, and installs on the Free plan", () => {
    const metrics = kit("daily-check-in.pack").contents.metrics!;
    expect(metrics).toHaveLength(FREE_PLAN_METRICS);
    const daily = metrics.filter((m) => !("formula" in m.metric));
    const weekly = metrics.filter((m) => "formula" in m.metric);
    expect(daily.map((m) => m.metric.name)).toEqual(["Mood", "Energy", "Stress", "Sleep", "Exercise"]);
    expect(weekly.map((m) => m.metric.name)).toEqual(daily.map((m) => `${m.metric.name}, weekly average`));
    for (const m of weekly) expect(m.metric).toMatchObject({ period: "week", aggregation: "average" });
    // The extras are not in the default kit, and are a separate optional kit that needs the larger plan next to it.
    const keys = metrics.map((m) => m.key);
    expect(keys).not.toEqual(expect.arrayContaining(["water"]));
    expect(kit("daily-check-in-extras").contents.metrics!.map((m) => m.key)).toEqual(["water", "weight", "good-thing"]);
  });

  it.each(files)("%s names the room it needs in its set-up and its guide", (f) => {
    const pack = load(f);
    const n = pack.contents.metrics!.length;
    expect(pack.setUp?.needs?.some((t) => t.includes(`Room for ${n} Metrics`))).toBe(true);
    expect(JSON.stringify(pack.guide?.beforeYouStart)).toContain(`Room for ${n} Metrics`);
  });

  it("reads 'mood 4, energy 3, sleep 7' as three values of the Daily check-in", () => {
    const fs = figures("daily-check-in.pack");
    const split = splitAndRead("mood 4, energy 3, sleep 7", fs);
    expect(split).toEqual([["Mood", 4], ["Energy", 3], ["Sleep", 7]]);
  });

  it("reads 'flowers 450' as a cost added to Flowers, which is a yearly sum that Total spent follows", () => {
    const fs = figures("project-budget");
    const r = readCapture("flowers 450", fs, ctx);
    expect(r).toMatchObject({ kind: "value", value: 450 });
    const flowers = fs.find((f) => f.name === "Flowers")!;
    expect(r.kind === "value" && r.figure).toBe(flowers.id);
    expect(flowers).toMatchObject({ rule: "add", period: "year" });
    const total = kit("project-budget").contents.metrics!.find((m) => m.key === "total")!.metric as { formula?: string };
    expect(total.formula).toContain("{flowers}");
  });
});

it("Spending: reads 'food 45' as a cost added to Food for the month, and the Subscriptions part can be left out", () => {
  const spending = kit("spending");
  const fs = figures("spending");
  const r = readCapture("food 45", fs, ctx);
  expect(r).toMatchObject({ kind: "value", value: 45 });
  const food = fs.find((f) => f.name === "Food")!;
  expect(r.kind === "value" && r.figure).toBe(food.id);
  expect(food).toMatchObject({ rule: "add", period: "month" });
  // The four Subscriptions Metrics, and nothing outside them reads them: without them the other six stand alone.
  const metrics = spending.contents.metrics!;
  const subs = metrics.filter((m) => m.metric.category === "Subscriptions");
  expect(subs.map((m) => m.key)).toEqual(["subs-month", "subs-count", "subs-year", "subs-saved"]);
  const subKeys = new Set(subs.map((m) => m.key));
  for (const m of metrics.filter((x) => !subKeys.has(x.key))) {
    const formula = (m.metric as { formula?: string }).formula ?? "";
    for (const k of subKeys) expect(formula).not.toContain(`{${k}}`);
  }
  expect(metrics.length - subs.length).toBe(6);
  expect(JSON.stringify(spending.contents.workflows)).toContain("Monthly subscriptions");
});

import { splitCapture } from "./capture-reading";
function splitAndRead(message: string, fs: CaptureFigure[]) {
  const split = splitCapture(message, fs, ctx);
  if (!split.ok) throw new Error(split.why);
  return split.parts.map((p) => {
    const r = readCapture(p.words, fs, ctx);
    return [r.kind === "value" ? fs.find((f) => f.id === r.figure)!.name : r.kind, r.kind === "value" ? r.value : null];
  });
}
