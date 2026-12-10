import { describe, expect, it } from "vitest";
import { pearson } from "./correlation";
import { seasonTakenOut } from "./season-adjust";
import { referencePartial } from "./test/reference/methods";
import { months } from "./test/fixtures";
import { exactOf } from "./test/reference/exact";
import { normalsOf } from "./test/reference/strength-simulation";

const season = (n: number, f: (k: number) => number) => months("2020-01", Array.from({ length: n }, (_, k) => f(k)));
const wave = (k: number) => 8 * Math.sin((2 * Math.PI * k) / 12 + 0.7);

describe("seasonTakenOut", () => {
  it("reads a pattern that is exact to the last digit as a pattern, and a flat line as none, on quarters", () => {
    const q = (f: (k: number) => number) => Array.from({ length: 12 }, (_, k) => ({ period: `${2020 + Math.floor(k / 4)}-${String(1 + 3 * (k % 4)).padStart(2, "0")}-01`, value: f(k) }));
    expect(seasonTakenOut([q((k) => [1, 3, 2, 5][k % 4]), q((k) => [4, 1, 7, 2][k % 4])], "quarter")?.removed).toBe(4);
    expect(seasonTakenOut([q(() => 4), q(() => 9)], "quarter")).toBeNull();
  });
  it("takes the pattern out of a third series too, without asking it to have one", () => {
    const z = normalsOf(3);
    const out = seasonTakenOut([season(36, (k) => wave(k) + z()), season(36, (k) => 2 * wave(k) + 1 + z()), season(36, () => 50 + z())], "month");
    expect(out?.series).toHaveLength(3);
  });
  it("gives null for a constant pair and for a pair of exact patterns without a trend", () => {
    expect(seasonTakenOut([season(36, () => 7), season(36, () => 7)], "month")).toBeNull();
    const steps = (k: number) => 3 * (k % 12);
    expect(seasonTakenOut([season(36, steps), season(36, (k) => 2 * steps(k) + 1)], "month")?.removed).toBe(12);
  });
  it("leaves nothing of an exact trend plus yearly pattern", () => {
    const out = seasonTakenOut([season(36, (k) => 100 + 0.6 * k + wave(k)), season(36, (k) => 5 - 0.2 * k + 2 * wave(k + 3))], "month");
    expect(out?.removed).toBe(12);
    for (const s of out!.series) expect(Math.max(...s.map((p) => Math.abs(p.value)))).toBeLessThan(1e-9);
  });
  it("gives null where there is no yearly pattern, too little history, or not months or quarters", () => {
    const z = normalsOf(5);
    const flat = () => season(36, () => 100 + 3 * z());
    expect(seasonTakenOut([flat(), flat()], "month")).toBeNull();
    expect(seasonTakenOut([season(23, wave), season(23, wave)], "month")).toBeNull();
    expect(seasonTakenOut([season(36, wave), flat()], "month")).toBeNull();
    expect(seasonTakenOut([season(36, wave), season(36, wave)], "week")).toBeNull();
  });
  it("needs two values for each month", () => {
    const a = season(36, wave).filter((_, i) => i !== 0 && i !== 12 && i !== 24);
    expect(seasonTakenOut([a, a], "month")).toBeNull();
  });
  // The reference works in exact fractions, which grow with every control: four quarters (a trend and three dummies) keep it to a blink, where twelve months took minutes.
  it("what is left is the correlation given a trend and the quarter dummies, as the reference works it out", () => {
    const z = normalsOf(11);
    const n = 20;
    const mk = (extra: number) => Array.from({ length: n }, (_, k) => Math.round(100 + 0.5 * k + 6 * [1, 3, 2, 5][k % 4] + extra * Math.cos(k * 1.3) + 2 * z()));
    const [x, y] = [mk(1), mk(3)];
    const q = (v: number[]) => v.map((value, k) => ({ period: `${2020 + Math.floor(k / 4)}-${String(1 + 3 * (k % 4)).padStart(2, "0")}-01`, value }));
    const out = seasonTakenOut([q(x), q(y)], "quarter")!;
    expect(out).not.toBeNull();
    const controls = [Array.from({ length: n }, (_, k) => k), ...Array.from({ length: 3 }, (_, i) => Array.from({ length: n }, (_, k) => (k % 4 === i + 1 ? 1 : 0)))];
    const ref = referencePartial(x.map(exactOf), y.map(exactOf), controls.map((c) => c.map(exactOf)));
    expect(ref.kind).toBe("ok");
    const r = pearson(out.series[0], out.series[1])!.r;
    if (ref.kind === "ok") expect(r ** 2).toBeCloseTo(Number(ref.r2.num) / Number(ref.r2.den), 6);
  });
  it("works on quarters", () => {
    const q = (f: (k: number) => number) => Array.from({ length: 16 }, (_, k) => ({ period: `${2020 + Math.floor(k / 4)}-${String(1 + 3 * (k % 4)).padStart(2, "0")}-01`, value: f(k) }));
    const out = seasonTakenOut([q((k) => 10 * [1, 3, 2, 5][k % 4] + k), q((k) => 4 * [2, 1, 4, 3][k % 4] - k)], "quarter");
    expect(out?.removed).toBe(4);
  });
});

describe("what the pair has left", () => {
  it("is flagged where nothing is left (exact lines) and where the sums overflow, and not for noisy ones", () => {
    const z = normalsOf(21);
    expect(seasonTakenOut([season(36, (k) => 100 + 0.6 * k + wave(k)), season(36, (k) => 5 - 0.2 * k + 2 * wave(k + 3))], "month")?.problem).toBe("nothing-left");
    expect(seasonTakenOut([season(36, (k) => 1e300 + 1e299 * wave(k)), season(36, (k) => 1e300 + 1e299 * wave(k + 1))], "month")?.problem).toBe("too-wide");
    expect(seasonTakenOut([season(36, (k) => 100 + wave(k) + 0.5 * z()), season(36, (k) => 50 + 2 * wave(k) + 0.5 * z())], "month")?.problem).toBeNull();
    // Size matters, not the level: a little noise on values near 1e6 is still something left.
    expect(seasonTakenOut([season(36, (k) => 1e6 + 0.3 * k + wave(k) + 0.01 * z()), season(36, (k) => 1e6 + wave(k + 2) + 0.01 * z())], "month")?.problem).toBeNull();
  });
});
