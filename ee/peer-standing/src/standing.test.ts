// The Method `standing` (spec 0097, ticket 1; GLOSSARY: Peer standing): hand-worked cases, the refusals, and a second implementation
// worked another way (whole numbers of hundredths, a count of better peers instead of a sort) that must agree on generated peers.
import { describe, expect, it } from "vitest";
import { peerStandingOf, type PeerInput, type StandingResult } from "./standing";

const peer = (name: string, value: number | null, extra: Partial<PeerInput> = {}): PeerInput => ({ id: name.toLowerCase(), name, value, unit: "%", format: "percent", polarity: "higher", period: "2026-Q3", ...extra });
const peers = (values: (number | null)[], extra: Partial<PeerInput> = {}) => values.map((v, i) => peer(`P${String.fromCharCode(65 + i)}`, v, extra));
const ok = (r: ReturnType<typeof peerStandingOf>): StandingResult => { if (r.kind !== "standing") throw new Error(r.reason); return r; };

describe("worked by hand", () => {
  it("5 peers 10, 20, 30, 40, 100: middle 30, quartiles at positions 1 and 3 are 20 and 40, a far-off 100 that moves nothing much", () => {
    const r = ok(peerStandingOf(peers([10, 20, 30, 40, 100])));
    expect([r.middle, r.quartiles, r.lowest.value, r.highest.value]).toEqual([30, { q1: 20, q3: 40 }, 10, 100]);
    expect(r.places.map((p) => [p.name, p.place])).toEqual([["PE", 1], ["PD", 2], ["PC", 3], ["PB", 4], ["PA", 5]]);
    // 100 is 70 from the middle, the median absolute deviation is 10: far off, but without it the middle is 25, a move of 5 (of a range of 90, a fifth is 18).
    expect(r.farOff).toEqual([]);
  });
  it("6 peers 1, 2, 3, 4, 5, 10: middle 3.5, q1 at position 1.25 is 2.25, q3 at 3.75 is 4.75", () => {
    const r = ok(peerStandingOf(peers([1, 2, 3, 4, 5, 10])));
    expect([r.middle, r.quartiles]).toEqual([3.5, { q1: 2.25, q3: 4.75 }]);
  });
  it("a far-off value pulls the middle across zero: -3, -2, -1, 1, 60, 60, 60 reads 1, and -1.5 without the three 60s", () => {
    const r = ok(peerStandingOf(peers([-3, -2, -1, 1, 60, 60, 60])));
    expect(r.middle).toBe(1);
    expect(r.farOff.map((f) => [f.name, f.middleWithout]).sort()).toEqual([["PE", -1.5], ["PF", -1.5], ["PG", -1.5]]);
  });
  it("under 5 peers there are no quartiles, only the range, the middle and the places", () => {
    const r = ok(peerStandingOf(peers([4, 9, 6, 1])));
    expect([r.quartiles, r.middle, r.lowest.value, r.highest.value]).toEqual([null, 5, 1, 9]);
    expect(ok(peerStandingOf(peers([4, 9, 6]))).quartiles).toBeNull();
  });
  it("higher is better puts the highest first, lower the lowest; a tie shares the place and the next is skipped", () => {
    const up = ok(peerStandingOf(peers([7, 7, 4])));
    expect(up.places.map((p) => [p.name, p.place, p.tied])).toEqual([["PA", 1, true], ["PB", 1, true], ["PC", 3, false]]);
    const down = ok(peerStandingOf(peers([7, 7, 4], { polarity: "lower" })));
    expect(down.places.map((p) => [p.name, p.place, p.tied])).toEqual([["PC", 1, false], ["PA", 2, true], ["PB", 2, true]]);
  });
  it("names who is lowest and highest, all of them on a tie", () => {
    const r = ok(peerStandingOf(peers([2, 9, 9, 5])));
    expect([r.lowest, r.highest]).toEqual([{ value: 2, names: ["PA"] }, { value: 9, names: ["PB", "PC"] }]);
  });
  it("a peer with no value is named, has no place, is never filled in, and is not counted", () => {
    const r = ok(peerStandingOf(peers([3, null, 1, 2])));
    expect([r.picked, r.counted, r.middle]).toEqual([4, 3, 2]);
    expect(r.places.map((p) => [p.name, p.value, p.place])).toEqual([["PA", 3, 1], ["PD", 2, 2], ["PC", 1, 3], ["PB", null, null]]);
  });
  it("all values the same: every share of them is that value, nobody is far off", () => {
    const r = ok(peerStandingOf(peers([5, 5, 5, 5, 5])));
    expect([r.middle, r.quartiles, r.farOff]).toEqual([5, { q1: 5, q3: 5 }, []]);
    expect(r.places.every((p) => p.place === 1 && p.tied)).toBe(true);
  });
  it("is exact on the text: 0.1, 0.2, 0.3 has the middle 0.2 and 0.1 + 0.2 is nowhere in it", () => {
    expect(ok(peerStandingOf(peers([0.1, 0.2, 0.3]))).middle).toBe(0.2);
    expect(ok(peerStandingOf(peers([0.1, 0.2, 0.3, 0.4, 0.5]))).quartiles).toEqual({ q1: 0.2, q3: 0.4 });
  });
  it("gives a minus zero as 0", () => {
    expect(Object.is(ok(peerStandingOf(peers([-0, -0, -0]))).middle, 0)).toBe(true);
  });
});

describe("refuses in words, and carries no number", () => {
  const refused = (r: ReturnType<typeof peerStandingOf>) => { if (r.kind !== "refusal") throw new Error("expected a refusal"); expect(Object.keys(r).sort()).toEqual(["kind", "reason"]); return r.reason; };
  it("under 3 peers with a value", () => {
    expect(refused(peerStandingOf(peers([1, 2])))).toBe("Needs at least 3 peers with a value in this period: 2 of 3.");
    expect(refused(peerStandingOf(peers([1, 2, null, null])))).toBe("Needs at least 3 peers with a value in this period: 2 of 3.");
    expect(refused(peerStandingOf([]))).toBe("Pick the Metrics to compare.");
  });
  it("mixed units, mixed periods, mixed polarities", () => {
    expect(refused(peerStandingOf([peer("A", 1), peer("B", 2), peer("C", 3, { unit: "€" })]))).toMatch(/not in one unit/);
    expect(refused(peerStandingOf([peer("A", 1), peer("B", 2), peer("C", 3, { period: "2026-Q2" })]))).toMatch(/not for the same period/);
    expect(refused(peerStandingOf([peer("A", 1), peer("B", 2), peer("C", 3, { polarity: "lower" })]))).toMatch(/do not agree/);
  });
  it("mixed formats, and values too large for the far-off arithmetic", () => {
    expect(refused(peerStandingOf([peer("A", 1), peer("B", 2), peer("C", 3, { format: "currency" })]))).toMatch(/not shown the same way/);
    expect(refused(peerStandingOf(peers([1, 2, 1e301])))).toMatch(/too large/);
  });
  it("polarity target, in this first version", () => {
    expect(refused(peerStandingOf(peers([1, 2, 3], { polarity: "target" })))).toMatch(/aims for a range/);
  });
  it("a value that is not a number", () => {
    expect(refused(peerStandingOf(peers([1, 2, NaN])))).toMatch(/not a number/);
    expect(refused(peerStandingOf(peers([1, 2, Infinity])))).toMatch(/not a number/);
  });
});

describe("the same answer worked another way", () => {
  // Hundredths as whole numbers; the quartile k/4 of n sorted values is (x[lo] * (4 - r) + x[lo + 1] * r) / 4 with (n - 1) * k = 4 * lo + r.
  const quarter = (hundredths: number[], k: number): number => {
    const x = [...hundredths].sort((a, b) => a - b);
    const t = (x.length - 1) * k;
    const [lo, r] = [Math.floor(t / 4), t % 4];
    return (r === 0 ? x[lo] * 4 : x[lo] * (4 - r) + x[lo + 1] * r) / 400 + 0;
  };
  const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

  it("agrees on 300 generated sets: middle, quartiles, extremes and places by counting the better peers", () => {
    const rnd = seeded(97);
    for (let run = 0; run < 300; run++) {
      const n = 3 + Math.floor(rnd() * 10);
      const polarity = rnd() < 0.5 ? "higher" : "lower";
      const cents = Array.from({ length: n }, () => (rnd() < 0.15 ? null : Math.round(rnd() * 40 - 20) * (rnd() < 0.5 ? 1 : 7) * (rnd() < 0.1 ? 40 : 1)));
      const valued = cents.filter((c): c is number => c !== null);
      const r = peerStandingOf(cents.map((c, i) => peer(`Q${i}`, c === null ? null : c / 100, { polarity })));
      if (valued.length < 3) { expect(r.kind).toBe("refusal"); continue; }
      const s = ok(r);
      expect(s.middle).toBe(quarter(valued, 2));
      expect(s.quartiles).toEqual(valued.length >= 5 ? { q1: quarter(valued, 1), q3: quarter(valued, 3) } : null);
      expect([s.lowest.value, s.highest.value]).toEqual([Math.min(...valued) / 100 + 0, Math.max(...valued) / 100 + 0]);
      // Places worked another way: sort best first and walk runs of equal values; a run starts at the number of peers before it plus one.
      const sorted = [...valued].sort((a, b) => (polarity === "higher" ? b - a : a - b));
      const walked = new Map<number, { place: number; tied: boolean }>();
      for (let at = 0, end = 0; at < sorted.length; at = end) {
        for (end = at; end < sorted.length && sorted[end] === sorted[at]; end++);
        walked.set(sorted[at], { place: at + 1, tied: end - at > 1 });
      }
      cents.forEach((c, i) => {
        const got = s.places.find((p) => p.id === `q${i}`)!;
        if (c === null) return expect([got.value, got.place]).toEqual([null, null]);
        expect([got.value, got.place, got.tied]).toEqual([c / 100, walked.get(c)!.place, walked.get(c)!.tied]);
      });
      // The places are in order, best first, those without a value last.
      const order = s.places.map((p) => p.place);
      expect(order.filter((p) => p !== null)).toEqual([...order.filter((p) => p !== null)].sort((a, b) => a! - b!));
      expect(order.indexOf(null) === -1 || order.slice(order.indexOf(null)).every((p) => p === null)).toBe(true);
    }
  });
  it("is the same on the same peers twice, in any order they are given", () => {
    const a = peers([5, 1, 9, 3, 7, 3]);
    expect(peerStandingOf(a)).toEqual(peerStandingOf([...a].reverse()));
  });
  it("carries only name, value and place of a peer, never anything else it was given", () => {
    const r = ok(peerStandingOf(peers([1, 2, 3]).map((p) => ({ ...p, slug: "secret", formula: "a+b" }) as PeerInput)));
    expect(JSON.stringify(r)).not.toMatch(/secret|a\+b/);
    expect(Object.keys(r.places[0]).sort()).toEqual(["id", "name", "place", "tied", "value"]);
  });
});
