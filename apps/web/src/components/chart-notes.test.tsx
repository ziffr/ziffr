// The marks a chart shows for Value Notes (spec 0064; GLOSSARY: Value Note): which get a label, and that each is a
// control a person reaches with the keyboard.
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { labelledPeriods, noteDots, type NoteMode } from "./chart-notes";
import type { ChartNotes } from "@ziffr/core/chart-notes";

// Outside a recharts chart a ReferenceDot draws nothing, so the mark is drawn here at a fixed point.
vi.mock("recharts", () => ({ ReferenceDot: ({ shape }: { shape: (p: { cx: number; cy: number }) => ReactElement }) => shape({ cx: 100, cy: 100 }) }));

const notes: ChartNotes = { "2026-03-01": { note: { id: 1, words: "Two fairs, one cancelled at short notice", author: "Sara", correctedBy: null, at: "2026-03-02T10:00:00Z", addedLater: false, writtenWhenItShowed: null }, more: 0 } };
const popup = { open: null, hold: () => {}, show: () => {}, leave: () => {}, close: () => {} };
const draw = (mode: NoteMode, width = 900) => renderToString(<svg>{noteDots({ notes, points: [{ period: "2026-02-01", value: 3 }, { period: "2026-03-01", value: 9 }], mode, width, popup, name: () => "Mar 2026" })}</svg>);

describe("note marks", () => {
  it("is a named control that the keyboard reaches, with a number and a label only when notes are on the chart", () => {
    const hover = draw("hover");
    expect(hover).toContain('role="button"');
    expect(hover).toContain('tabindex="0"');
    expect(hover).toContain('aria-label="Note on Mar 2026"');
    expect(hover).not.toContain("Two fairs");
    expect(draw("chart")).toContain("Two fairs, one ca…");
    expect(draw("chart", 320)).not.toContain("Two fairs");
    expect(draw("off")).toBe("<svg></svg>");
  });

  it("labels the latest and the largest change, never two that would overlap", () => {
    const noted = Array.from({ length: 12 }, (_, index) => ({ period: `p${index}`, index, change: index === 2 ? 50 : 1 }));
    expect([...labelledPeriods(noted, 12, 960)].sort()).toEqual(["p11", "p2", "p9"]);
    expect(labelledPeriods(noted, 12, 320).size).toBe(0);
  });
});
