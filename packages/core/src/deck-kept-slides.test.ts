// A Section of a Snapshot on a made deck (GLOSSARY: Section, Deck, Snapshot), as far as it needs no database.
import { expect, it } from "vitest";
import { keptForm } from "./deck-kept-slides";
import { DECK_DESCRIPTION_LIMITS as LIMITS } from "@ziffr/pack/deck-description";
import type { ShownSnapshot } from "./snapshots";
import type { Widget } from "./types";

const widget = (id: number, template: string, y: number, metric_ids: number[]) => ({ id, template, metric_ids, settings: {}, title: null, x: 0, y, w: 12, h: 1 }) as unknown as Widget;

it("leaves out a Section with more cards than a slide takes, instead of failing the read", () => {
  const bar = widget(1, "section", 0, []);
  const cards = Array.from({ length: LIMITS.sectionCards + 1 }, (_, i) => widget(i + 2, "number", i + 1, [7]));
  const s = { widgets: [bar, ...cards], cutSections: [], data: { metrics: [{ id: 7 }] } } as unknown as ShownSnapshot;
  expect(keptForm(s, bar)).toBeNull();
});
