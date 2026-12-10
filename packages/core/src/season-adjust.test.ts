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
  it("what is left is the correlation given a trend and the 11 month dummies, as the reference works it out", () => {
    const z = normalsOf(11);
    const mk = (extra: number) => Array.from({ length: 36 }, (_, k) => Math.round((100 + 0.5 * k + wave(k) + extra * Math.cos(k * 1.3) + 2 * z()) * 100) / 100);
    const [x, y] = [mk(1), mk(3)];
    const out = seasonTakenOut([months("2020-01", x), months("2020-01", y)], "month")!;
    const controls = [Array.from({ length: 36 }, (_, k) => k), ...Array.from({ length: 11 }, (_, i) => Array.from({ length: 36 }, (_, k) => (k % 12 === i + 1 ? 1 : 0)))];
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
