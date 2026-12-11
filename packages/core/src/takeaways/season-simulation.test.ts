// The correlation-type Methods on Metrics that share a yearly season and a trend (GLOSSARY: Takeaway; issue 2496). Seeded and deterministic.
// Before the season and trend were taken out, 15 to 57 % of unrelated pairs and 54 to 92 % of pairs that only shared the season got a strength word.
import { describe, expect, it } from "vitest";
import { SEASON_METHODS, seasonRate } from "../test/reference/season-simulation";

const PAIRS = 200;
const share = (m: (typeof SEASON_METHODS)[number], kind: Parameters<typeof seasonRate>[1], n: number) => 100 * seasonRate(m, kind, n, PAIRS);

describe("a shared season and trend is not read as a link", () => {
  for (const method of ["plain", "rank", "partial", "lagged"] as const) {
    it(`${method}: unrelated and season-only pairs rarely get a strength word`, () => {
      for (const n of [24, 36, 60]) {
        expect(share(method, "independent", n)).toBeLessThanOrEqual(8);
        expect(share(method, "same season", n)).toBeLessThanOrEqual(10);
      }
    }, 120_000);
  }
  it("still finds a real shared driver on top of the season at three years or more", () => {
    expect(share("plain", "driver", 60)).toBeGreaterThanOrEqual(40);
    expect(share("rank", "driver", 60)).toBeGreaterThanOrEqual(35);
    expect(share("partial", "driver", 60)).toBeGreaterThanOrEqual(60);
    expect(share("lagged", "driver", 60)).toBeGreaterThanOrEqual(30);
    expect(share("plain", "driver", 36)).toBeGreaterThanOrEqual(30);
  }, 120_000);
});
