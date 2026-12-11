// A Pack's Allowed range (GLOSSARY: Allowed range, Pack; spec 0107, #2578): ziffr.metric/3 may suggest one. The kit check
// may never allow what the Metric form and the core refuse, so it is held against cleanAllowedRange here, and the install
// ignores the fields until the range is switched on for people.
import { describe, expect, it } from "vitest";
import { checkMetricFileValue } from "./metric-file";
import { checkPackValue } from "./pack";
import { storedItems } from "./packs";
import { cleanAllowedRange } from "./allowed-range";

const base = { format: "ziffr.metric/3", name: "Share", period: "month", aggregation: "last", polarity: "higher" };
const pack = (m: object) => ({ format: "ziffr.pack/1", id: "acme/share", name: "Share", version: "1.0.0", summary: "Share", author: { name: "Acme" }, license: "MIT", contents: { metrics: [{ key: "share", metric: { ...base, ...m } }] } });

describe("the kit check and the core agree on an allowed range", () => {
  const ends: unknown[] = [0, 100, -5, 1e15, 1e15 + 1, -1e15 - 1, "5", null, NaN, Infinity, true];
  for (const lo of ends) for (const hi of ends) {
    it(`min ${String(lo)} max ${String(hi)}`, () => {
      const core = cleanAllowedRange(lo, hi);
      // A file carries a field or leaves it out; null and NaN do not exist in a JSON file as a number.
      const file = { ...base, ...(lo === null ? {} : { allowedMin: lo }), ...(hi === null ? {} : { allowedMax: hi }) };
      const kit = checkMetricFileValue(JSON.parse(JSON.stringify(file, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "x" : v))));
      // A string is never a number in a file; the form reads "5" as 5, so the kit may be stricter, never looser.
      if (core.problem !== undefined) expect(kit.ok, core.problem).toBe(false);
      else if (typeof lo !== "string" && typeof hi !== "string") expect(kit.ok).toBe(true);
    });
  }
});

describe("installing a kit with a range", () => {
  it("stores nothing of it, so nothing is held and an update proposes nothing", () => {
    const plain = checkPackValue(pack({}));
    const ranged = checkPackValue(pack({ allowedMin: 0, allowedMax: 100 }));
    expect(plain.ok && ranged.ok).toBe(true);
    if (!plain.ok || !ranged.ok) return;
    const [a] = storedItems(plain.pack).catalog;
    const [b] = storedItems(ranged.pack).catalog;
    expect(Object.keys(b).filter((k) => k.startsWith("allowed"))).toEqual([]);
    expect(b.hash).toBe(a.hash);
  });
});
