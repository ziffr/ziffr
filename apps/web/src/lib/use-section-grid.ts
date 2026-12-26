"use client";
// Sections on the grid of a Dashboard (GLOSSARY: Section): what is drawn while some are folded, and the true places behind it. Only true places are ever saved, so folding never moves
// anything for someone else.
import { useState } from "react";
import type { Layout } from "react-grid-layout";
import { canMoveSection, dropSection, foldedCards, foldLayout, moveSection, SECTION_KIND, unfoldLayout } from "@ziffr/core/section-rules";
import type { Widget } from "@ziffr/core/types";
import { useSectionFolds } from "./use-section-folds";

/** What the grid draws of `layout` and how a change to it is read back. */
export function useSectionGrid(widgets: Widget[], layout: Layout) {
  const kinds = new Map(widgets.map((w) => [String(w.id), w.template]));
  const placed = (l: Layout) => l.filter((it) => it.i !== "__dropping-elem__").map((it) => ({ ...it, id: it.i, template: kinds.get(it.i) ?? "" }));
  const { folded, toggle, printing } = useSectionFolds(widgets);
  // Goes up when the grid must be drawn afresh: it does not take in a layout equal to the one it was last given, so a Section let go where it stood would stay where it was dropped.
  const [redraw, setRedraw] = useState(0);
  const full = placed(layout);
  const drawn = folded.size ? foldLayout(full, folded) : full;
  return {
    drawn, redraw, folded, toggle, printing,
    /** The cards hidden now. */
    away: foldedCards(full, folded),
    /** The widgets at the places they have now, which a move just made has already changed: a Section speaks for the cards under it. */
    standing: widgets.map((w) => { const at = full.find((it) => it.id === String(w.id)); return at ? { ...w, x: at.x, y: at.y, w: at.w, h: at.h } : w; }),
    /** The true place of something dropped at `at` while something above it is folded: above what is drawn at that height, as the grid shows it while it is held there. */
    trueAt: (at: { x: number; y: number }) => {
      if (!folded.size) return at;
      const shown = [...drawn.map((it) => (it.y >= at.y ? { ...it, y: it.y + 1 } : it)), { i: "new", id: "new", template: "", ...at, w: 1, h: 1 }];
      return { x: at.x, y: unfoldLayout(full, shown, folded).find((it) => it.id === "new")?.y ?? at.y };
    },
    /** The true places after the grid was let go as `l`; `moved` is the widget that was dragged. A Section takes its cards along, and what was hidden goes back under its own Section. */
    settle: (l: Layout, moved?: string): Layout => {
      if (moved === undefined || kinds.get(moved) !== SECTION_KIND) return unfoldLayout(full, placed(l), folded);
      setRedraw((n) => n + 1);
      return unfoldLayout(full, dropSection(drawn, placed(l), moved), folded);
    },
    canMove: (id: number, by: -1 | 1) => canMoveSection(full, String(id), by),
    move: (id: number, by: -1 | 1): Layout => moveSection(full, String(id), by),
  };
}
