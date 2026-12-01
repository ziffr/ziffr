// The false-discovery simulation of the Heads-ups (spec 0041, Testing Decisions; ticket 13), the planted pairs: a pair that moves
// together among 150 Metrics of noise is found, one that stops is found stopping, and one that carries on is not said to have
// stopped. Unrelated Metrics alone are in heads-up-simulation.test.ts. Not run by the mutation testing: it takes minutes and
// tests no line on its own.
import { describe, expect, it } from "vitest";
import { FAMILIES, FULL, headsUpsFor, metricsOf, normalsOf, PLANT } from "../test/reference/heads-up-pair-sim";

describe("a pair that moves together among 150 Metrics of noise", () => {
  /** Metric 1 and Metric 2 are planted: 2 follows 1 by `lag` periods (a negative lag: 1 follows 2) with noise of `sd`. */
  const planted = (run: number, n: number, lag: number, sd: number, families = ["white", "walk", "ar9", "ma3", "drift"]) => {
    const z = normalsOf(9000 + run);
    const changes = Array.from({ length: n + 4 }, z);
    const level = (c: number[]) => { let v = 100; return c.slice(0, n).map((d) => (v += d)); };
    const series = new Map(metricsOf(150).map((m) => [m.id, FAMILIES[families[(m.id + run) % families.length]](n, z)]));
    const lead = Math.abs(lag);
    const follower = Array.from({ length: n }, (_, t) => (t - lead >= 0 ? changes[t - lead] : z()) + sd * z());
    series.set(1, lag >= 0 ? level(changes) : level(follower));
    series.set(2, lag >= 0 ? level(follower) : level(changes));
    return headsUpsFor(series, n);
  };

  it.each([[0], [2], [-2], [3]])("is found at a delay of %i periods, with that delay, in every one of the runs, and nothing else is reported", (lag) => {
    for (let run = 0; run < PLANT; run++) {
      const { ups, rows } = planted(run, 48, lag, 0.3);
      const found = ups.filter((u) => u.kind === "moving-together");
      expect(found.map((u) => u.metrics), `run ${run}`).toEqual([[1, 2]]);
      expect(rows.find((r) => r.a === 1 && r.b === 2)!.full.lag, `run ${run}`).toBe(lag);
      expect(ups.length, `run ${run}`).toBe(1);
      const sentence = found[0].takeaway.sentence!;
      if (lag === 0) expect(sentence).toContain("have started moving together (strong, over");
      else expect(sentence).toContain(`${lag > 0 ? "Metric 1" : "Metric 2"} rises`);
    }
  }, 120_000);

  it("is found even when it is not perfect: noise as large as half the signal, over 60 months, in at least 18 of 20 runs", () => {
    let found = 0;
    for (let run = 0; run < PLANT; run++) found += planted(run, 60, 1, 0.5).ups.filter((u) => u.kind === "moving-together").length;
    expect(found).toBeGreaterThanOrEqual(PLANT - 2);
  }, 120_000);

  it("is not made out of nothing: the same pair planted with no link at all is not found, in any of 20 runs", () => {
    for (let run = 0; run < PLANT; run++) expect(planted(run, 48, 2, 1e9).ups, `run ${run}`).toEqual([]);
  }, 120_000);
});

describe("a pair that has stopped moving together among 150 Metrics of noise", () => {
  /** Metrics 1 and 2 move together for the first n − 6 months. Then, with `how` "orthogonal", the changes of 2 over the last 6 months are
   * made uncorrelated with those of 1 (r = 0 by construction), with "random" they are fresh noise, and with "carry" the pair carries on. */
  const stops = (run: number, n: number, how: "orthogonal" | "random" | "carry") => {
    const z = normalsOf(11000 + run);
    const changes = Array.from({ length: n }, z);
    const level = (c: number[]) => { let v = 100; return c.map((d) => (v += d)); };
    const series = new Map(metricsOf(150).map((m) => [m.id, FAMILIES[["white", "walk", "ar9", "ma3", "drift"][(m.id + run) % 5]](n, z)]));
    const second = changes.map((d) => d + 0.15 * z());
    if (how !== "carry") {
      const fresh = Array.from({ length: 6 }, z);
      const tail = changes.slice(n - 6);
      const centred = (v: number[]) => v.map((x) => x - v.reduce((a, b) => a + b, 0) / v.length);
      const [x, e] = [centred(tail), centred(fresh)];
      const c = x.reduce((a, xi, i) => a + xi * e[i], 0) / x.reduce((a, xi) => a + xi * xi, 0);
      const orthogonal = e.map((ei, i) => ei - c * x[i]);
      (how === "orthogonal" ? orthogonal : fresh).forEach((v, i) => { second[n - 6 + i] = v; });
    }
    series.set(1, level(changes));
    series.set(2, level(second));
    return headsUpsFor(series, n);
  };
  it("is found stopping, once, and not as moving together, when the last 6 months are uncorrelated, in at least 19 of 20 runs, with the sentence of the spec", () => {
    let found = 0;
    for (let run = 0; run < PLANT; run++) {
      const { ups } = stops(run, 48, "orthogonal");
      const stopped = ups.filter((u) => u.kind === "stopped-moving-together");
      if (stopped.length > 0) expect(ups.filter((u) => u.kind === "moving-together"), `run ${run}`).toEqual([]);
      expect(stopped.map((u) => u.metrics.join()), `run ${run}`).toEqual(stopped.length ? ["1,2"] : []);
      if (stopped.length === 1) {
        found++;
        expect(stopped[0].takeaway.sentence).toBe("Metric 1 and Metric 2 used to move together. Over the last 6 months, they have not.");
        expect(stopped[0].takeaway.footer).toBe("This shows what has gone together, not what caused what.");
      }
    }
    expect(found).toBeGreaterThanOrEqual(PLANT - 1);
  }, 120_000);
  // With 6 pairs two unrelated series have |r| of 0.3 or more in more than half the runs (r is that loose), so the rule "under 0.3" finds
  // a stop that is only noise about every second time; and with 150 Metrics the history before must itself pass the correction for 11,175
  // pairs. What it must never do is report a pair as both, or name anything but the planted pair.
  it("is found stopping in some of the runs where the last 6 months are fresh noise, never as both, and never about another pair", () => {
    let found = 0;
    for (let run = 0; run < PLANT; run++) {
      const { ups } = stops(run, 48, "random");
      expect(ups.filter((u) => u.metrics.join() !== "1,2"), `run ${run}`).toEqual([]);
      const kinds = ups.map((u) => u.kind);
      expect(kinds.length, `run ${run}`).toBeLessThanOrEqual(1);
      found += kinds.filter((k) => k === "stopped-moving-together").length;
    }
    expect(found).toBeGreaterThanOrEqual(FULL ? 4 : 0);
  }, 120_000);
  it("is not said to have stopped when it carries on: no Heads-up of that kind in at least 19 of 20 runs, and it is reported as moving together in at least 18", () => {
    let [stopped, moving] = [0, 0];
    for (let run = 0; run < PLANT; run++) {
      const { ups } = stops(run, 48, "carry");
      stopped += ups.filter((u) => u.kind === "stopped-moving-together").length;
      moving += ups.filter((u) => u.kind === "moving-together" && u.metrics.join() === "1,2").length;
      expect(ups.filter((u) => u.metrics.join() !== "1,2"), `run ${run}`).toEqual([]);
    }
    expect(stopped).toBeLessThanOrEqual(FULL ? 1 : 0);
    expect(moving).toBeGreaterThanOrEqual(PLANT - 2);
  }, 120_000);
});
