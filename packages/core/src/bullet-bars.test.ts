// The bullet mark's numbers (GLOSSARY: Bullet chart, Target Range, Forecast): one scale from 0 that holds the value, the
// Target Range and the forecast's end; the words are the progress mark's, and a missing Target Range, value or forecast is
// said in words and never made up.
import { describe, expect, it } from "vitest";
import { bulletModel, type BulletData } from "./bullet-bars";
import { progressModel } from "./progress-bars";
import type { Metric, Point } from "./types";

const base: Metric = { id: 1, slug: "m", name: "Sales", owner_id: "o", description: "", unit: "", unit_position: "after", format: "number", decimals: 0, polarity: "higher", target_min: null, target_max: null, attainment_method: null, formula: null, from_catalog_id: null, created_at: "2026-01-01T00:00:00Z", aggregation: "sum", period: "month", submission_rule: "overwrite", sources: [] };
const metric = (change: Partial<Metric> = {}): Metric => ({ ...base, ...change });
const pts = (...values: number[]): Point[] => values.map((value, i) => ({ period: `2026-0${i + 1}-01`, value }));
const data = (series: Record<string, Point[]>): BulletData => ({ series, targets: {}, numberStyle: "1,234.5", attainmentMethod: "ratio", yearStart: 1 } as BulletData);
const rows = (metrics: Metric[], d: BulletData) => {
  const m = bulletModel(metrics, d);
  if (!m.ok) throw new Error(m.reason);
  return m.rows;
};

describe("bulletModel", () => {
  it("draws a band for a range, a line for one limit and neither without a Target Range, saying so", () => {
    const [band] = rows([metric({ polarity: "target", target_min: 80, target_max: 100 })], data({ m: pts(60, 90) }));
    expect(band.band).not.toBeNull();
    expect(band.targetTick).toBeNull();
    const [line] = rows([metric({ target_min: 100 })], data({ m: pts(60, 92) }));
    expect(line.band).toBeNull();
    expect(line.targetTick).not.toBeNull();
    const [none] = rows([metric()], data({ m: pts(60, 92) }));
    expect(none.band).toBeNull();
    expect(none.targetTick).toBeNull();
    expect(none.words).toBe("No Target Range");
    expect(none.fill).not.toBeNull();
  });

  it("says the same about value and target as the progress mark", () => {
    const m = metric({ target_min: 100 });
    const d = data({ m: pts(60, 92) });
    const p = progressModel([m], d);
    if (!p.ok) throw new Error(p.reason);
    const [r] = rows([m], d);
    expect([r.value, r.words, r.status, r.target]).toEqual([p.rows[0].value, p.rows[0].words, p.rows[0].status, p.rows[0].target]);
  });

  it("puts the forecast's end on the same scale from 0, with its period and value written", () => {
    const [r] = rows([metric({ target_min: 100 })], data({ m: pts(10, 20, 30, 40, 50, 60) }));
    expect(r.forecast).not.toBeNull();
    expect(r.forecast!.label).toMatch(/^Forecast .+: \d/);
    expect(r.forecastWords).toBe(r.forecast!.label);
    // Growing values forecast past the latest value, and the scale still holds every shape inside 0 to 1.
    expect(r.forecast!.at).toBeGreaterThan(r.fill!);
    for (const x of [r.fill!, r.forecast!.at, r.targetTick!]) expect(x).toBeGreaterThanOrEqual(0);
    for (const x of [r.fill!, r.forecast!.at, r.targetTick!]) expect(x).toBeLessThanOrEqual(1);
  });

  it("says why there is no forecast and never invents one from too few values", () => {
    const [r] = rows([metric({ target_min: 100 })], data({ m: pts(60, 92) }));
    expect(r.forecast).toBeNull();
    expect(r.forecastWords).toBe("No forecast: needs at least 4 values, has 2");
  });

  it("says 'No value yet' for a Metric without values and draws nothing for it", () => {
    const [r] = rows([metric({ target_min: 100 })], data({ m: [] }));
    expect(r).toMatchObject({ value: null, fill: null, band: null, forecast: null, words: "No value yet" });
  });

  it("holds every Metric in the text alternative, in order, and refuses more than twelve", () => {
    const a = metric({ id: 1, name: "A" });
    const b = metric({ id: 2, slug: "n", name: "B" });
    const m = bulletModel([a, b], data({ m: pts(1), n: pts(2) }));
    if (!m.ok) throw new Error(m.reason);
    expect(m.alt.indexOf("A: 1")).toBeGreaterThan(-1);
    expect(m.alt.indexOf("A: 1")).toBeLessThan(m.alt.indexOf("B: 2"));
    const many = Array.from({ length: 13 }, (_, i) => metric({ id: i + 1, slug: `s${i}` }));
    expect(bulletModel(many, data({}))).toMatchObject({ ok: false });
    expect(bulletModel([], data({}))).toMatchObject({ ok: false });
  });
});
