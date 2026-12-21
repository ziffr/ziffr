// The Make blueprint (GLOSSARY: Feed, Feed Key): valid JSON in Make's import shape, the Feed's address and the Metrics' slugs in it, and no key.
import { describe, expect, it } from "vitest";
import { MAKE_KEY_PLACEHOLDER, MAKE_TEMPLATES, makeFeedBlueprint } from "./make-blueprint";

describe("makeFeedBlueprint", () => {
  const bp = makeFeedBlueprint({ siteUrl: "https://ziffr.example.org/", metricSlugs: ["headcount", "attrition"] });
  const text = JSON.stringify(bp);

  it("is one HTTP module in Make's blueprint shape that posts to this Ziffr's Feed address", () => {
    expect(JSON.parse(text)).toEqual(bp);
    expect(bp.flow).toHaveLength(1);
    const m = bp.flow[0];
    expect(m.module).toBe("http:ActionSendData");
    expect(m.mapper.url).toBe("https://ziffr.example.org/api/v1/feed/observations");
    expect(m.mapper.method).toBe("post");
    expect(m.mapper.bodyType).toBe("raw");
    expect(m.mapper.contentType).toBe("application/json");
    expect(bp.metadata.version).toBe(1);
  });

  it("names every Metric in the body, which is not valid JSON until the numbers are put in", () => {
    const data = bp.flow[0].mapper.data;
    expect(data).toContain('"metric":"headcount"');
    expect(data).toContain('"metric":"attrition"');
    expect(() => JSON.parse(data)).toThrow();
    expect(JSON.parse(data.replaceAll("REPLACE-WITH-NUMBER", "1")).items).toHaveLength(2);
  });

  it("carries no secret: the Feed Key is a placeholder", () => {
    expect(bp.flow[0].mapper.headers).toEqual([{ name: "Authorization", value: MAKE_KEY_PLACEHOLDER }]);
    expect(text).not.toMatch(/zk_/);
  });

  it("is listed once, with plain words", () => {
    expect(MAKE_TEMPLATES.map((t) => t.id)).toEqual(["send-values"]);
  });
});
