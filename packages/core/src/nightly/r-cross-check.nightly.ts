// The Methods against R on fixed datasets (GLOSSARY: Method; docs/guides/how-we-know-the-numbers-are-right.md): a second program, written by
// other people, given the same numbers. The datasets are committed (test/reference/fixtures/r/datasets.json, made once with a fixed seed by
// make-datasets.mjs); the expected values are made by R in the nightly job (fixtures/r/expected.R: cor.test, ppcor::pcor.test, forecast::ets)
// and are not typed by hand (expected.json is committed, and made again by R in the job). Without it the checks are skipped and say so; in the job (R_REQUIRED=1) a missing
// file fails.
// Tolerances: correlations, rank correlations, partial correlations and lagged correlations agree with R to 1e-9 absolute (r is exact to double precision);
// the chance (a p-value, from an incomplete beta in both programs) to 1e-6 relative, which is what the code checks (the two programs differ in the last digits of a p-value only). forecast::ets estimates its own start values where the Methods start from
// the first values, so the forecasts cannot be identical: each forecast must lie within half of R's typical miss of R's (the seasonal one on series that have a season only), and the typical miss
// within 30 % of R's. (Those two bounds are far tighter than the ranges the Methods state, and far looser than a wrong formula would pass.)
// The 80 % range is compared by its width for each period ahead, in typical misses, to 1e-4: how much it widens and the 80 % point do not
// depend on the start values, so they must agree. (The range a Takeaway states is calibrated on the Method's own past misses, which R does not do.)
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pearson } from "../correlation";
import { forecast, holtSpreadFactor } from "../forecast";
import { nearest } from "../exact";
import { holtWinters } from "../methods/holt-winters";
import { laggedCorrelation } from "../methods/lagged-correlation";
import { Z80 } from "../methods/normal-curve";
import { partialCorrelation } from "../methods/partial-correlation";
import { pValueOfR } from "../methods/p-value";
import { spearman } from "../methods/spearman";
import { monthly } from "./sim";

const dir = new URL("../test/reference/fixtures/r/", import.meta.url);
const present = existsSync(new URL("expected.json", dir));
if (!present && process.env.R_REQUIRED) throw new Error("R_REQUIRED is set but fixtures/r/expected.json is missing: the R step of the job did not run (expected.R)");
const given = JSON.parse(readFileSync(new URL("datasets.json", dir), "utf8"));
const want = present ? JSON.parse(readFileSync(new URL("expected.json", dir), "utf8")) : null;
const series = (name: string) => monthly(given.series[name]);
const near = (got: number, expected: number, tolerance: number, what: string) => expect(Math.abs(got - expected), `${what}: ours ${got}, R ${expected}`).toBeLessThanOrEqual(tolerance);
const relative = (got: number, expected: number, what: string) => expect(Math.abs(got - expected) / Math.max(Math.abs(expected), 1e-300), `${what}: ours ${got}, R ${expected}`).toBeLessThanOrEqual(1e-6);

describe.skipIf(!present)(`against R (${want?.versions?.R ?? "not run here"}; ppcor ${want?.versions?.ppcor}, forecast ${want?.versions?.forecast})`, () => {
  it("Pearson's r and its chance, and Spearman's rho, equal cor.test", () => {
    expect(want.correlations.length).toBeGreaterThan(0);
    for (const c of want.correlations) {
      const [a, b] = [series(c.a), series(c.b)];
      const p = pearson(a, b)!;
      expect(p.n).toBe(c.n);
      near(p.r, c.pearson_r, 1e-9, `${c.a} and ${c.b}: r`);
      relative(pValueOfR(p.r, p.n), c.pearson_p, `${c.a} and ${c.b}: chance`);
      near(spearman(a, b)!.rho, c.spearman_rho, 1e-9, `${c.a} and ${c.b}: rho`);
    }
  });
  it("the partial correlation and its chance equal ppcor::pcor.test", () => {
    expect(want.partials.length).toBeGreaterThan(0);
    for (const c of want.partials) {
      const r = partialCorrelation(series(c.a), series(c.b), ([] as string[]).concat(c.held).map(series));
      expect(r.ok).toBe(true);
      // The chance the app reads for a partial correlation: the chance of r on the periods less the Metrics held.
      if (r.ok) { expect(r.n).toBe(c.n); near(r.r, c.estimate, 1e-9, `${c.a} and ${c.b} holding ${c.held}: r`); relative(pValueOfR(r.r, r.n - r.held), c.p, `${c.a} and ${c.b} holding ${c.held}: chance`); }
    }
  });
  it("the correlation at each delay equals cor.test of the shifted pairs", () => {
    expect(want.lagged.length).toBeGreaterThan(0);
    for (const c of want.lagged) {
      const got = laggedCorrelation(series(c.a), series(c.b), "month", c.lags.length - 1);
      expect(got.lags.length).toBe(c.lags.length);
      for (const l of c.lags) {
        const mine = got.lags.find((x) => x.lag === l.lag)!;
        expect(mine.n).toBe(l.n);
        near(mine.r, l.r, 1e-9, `${c.a} before ${c.b} by ${l.lag}: r`);
      }
    }
  });
  for (const method of ["holt", "holtWinters"] as const) {
    it(`${method === "holt" ? "Holt's forecast" : "the seasonal forecast"} agrees with forecast::ets at the same smoothing, within half a typical miss`, () => {
      expect(want.ets.length).toBeGreaterThan(0);
      for (const c of want.ets) {
        // The seasonal Method is only asked about series that have a season: on a random walk the two start values differ by more than any stated tolerance, and the Method would not be chosen.
        if (method === "holtWinters" && c.series === "walk") continue;
        const points = series(c.series);
        const r = c[method];
        const ours = method === "holt" ? forecast(points, "month", 3) : holtWinters(points, "month", c.season, 3);
        expect(ours && (method === "holt" || (ours as { ok: boolean }).ok), `${c.series}: the Method gave no forecast`).toBeTruthy();
        const got = ours as { points: { value: number; sd?: number }[]; sd: number };
        got.points.forEach((p, i) => near(p.value, r.forecast[i], 0.5 * r.sigma, `${c.series} ${method} ${i + 1} ahead`));
        near(got.sd, r.sigma, 0.3 * r.sigma, `${c.series} ${method} typical miss`);
        // expected.json as committed may be older than expected.R: the job makes it again first, so there the range is always compared.
        if (!r.lower80 && !process.env.R_REQUIRED) continue;
        got.points.forEach((p, i) => {
          const spreads = method === "holt" ? Math.sqrt(nearest(holtSpreadFactor(i + 1))) : p.sd! / got.sd;
          near(Z80 * spreads, (r.upper80[i] - r.lower80[i]) / (2 * r.sigma), 1e-4, `${c.series} ${method} width of the 80 % range ${i + 1} ahead, in typical misses`);
        });
      }
    });
  }
});

describe.skipIf(present)("against R", () => {
  it.skip("has not run here: fixtures/r/expected.json is made by R in the nightly job (Rscript expected.R)", () => undefined);
});
