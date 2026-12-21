// The picture on a card of one of Ziffr's own Packs (GLOSSARY: Pack, Sample Data).
import { describe, expect, it } from "vitest";
import { bundledPacks } from "./included-packs";
import { kitThumb } from "./kit-thumb";

describe("kitThumb", () => {
  const thumbs = [...bundledPacks().values()].map(({ id, pack }, i) => ({ id, pack, thumb: kitThumb(pack, i, (_, v) => String(v)) }));

  it("draws every bundled Pack, its dashboard and its deck where it has one", () => {
    for (const { id, pack, thumb } of thumbs) {
      expect(thumb.tiles.length > 0, id).toBe(Boolean(pack.contents.dashboards?.length));
      if (pack.contents.dashboards?.length) expect(thumb.tiles.length, id).toBeGreaterThanOrEqual(2);
      expect(Boolean(thumb.slide), id).toBe(Boolean(pack.contents.decks?.length));
      // Without a dashboard the slide must not be a page of empty boxes.
      if (thumb.slide && !pack.contents.dashboards?.length) expect(thumb.slide.figures.length, id).toBeGreaterThanOrEqual(3);
      expect(thumb.slide?.title ?? "", id).not.toContain("{");
    }
  });
});
