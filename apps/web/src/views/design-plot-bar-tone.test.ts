// A status-coloured bar: Good where the target was met, Bad where it was missed, the data colour without a target.
import { describe, expect, it } from "vitest";
import { barTone, TONE } from "./design-plot";
import { health } from "@ziffr/core/format";

describe("barTone", () => {
  const target = { target_min: 10, target_max: null };
  const none = { target_min: null, target_max: null };
  it("is Good for a period that met its target and Bad for one that missed it", () => {
    expect(barTone("status", health(target, 12), TONE.data)).toBe(TONE.good);
    expect(barTone("status", health(target, 8), TONE.data)).toBe(TONE.bad);
  });
  it("keeps the data colour for a Metric without a target or a period without a number", () => {
    expect(barTone("status", health(none, 12), TONE.data)).toBe(TONE.data);
    expect(barTone("status", health(target, null), TONE.data)).toBe(TONE.data);
  });
  it("leaves every other tone as it is", () => {
    expect(barTone("accent", "bad", TONE.accent)).toBe(TONE.accent);
  });
});
