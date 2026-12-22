// The figure a Feed brings in for a Metric (spec 0130, GLOSSARY: Feed figure) reaches a feed's fetch function as data: a string or null, on the Metric it is handed.
import { describe, expectTypeOf, it } from "vitest";
import type { FeedMetric } from "@ziffr/sdk";
import type { FetchContext } from "./index";

describe("the Feed figure in the feed kit's types", () => {
  it("is on the Metric a fetch function is given, as text or null", () => {
    expectTypeOf<FetchContext["metric"]["figure"]>().toEqualTypeOf<string | null>();
    expectTypeOf<FeedMetric["figure"]>().toEqualTypeOf<string | null>();
    expectTypeOf<FeedMetric>().toHaveProperty("figure");
  });
});
