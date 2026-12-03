// Undo of a bulk upload (GLOSSARY: Undo): the grouping and the words are pure.
import { describe, expect, it } from "vitest";
import { groupUploads, periodRange, undoneWords } from "./undo-groups";
import { moreThanOffered, type UndoOffer } from "./undo-offer";

const offer = (day: number, at: string, recording = day): UndoOffer => ({
  metric: "m", period: `2026-11-${String(day).padStart(2, "0")}`, periodLabel: `${day} Nov 2026`, recording, value: "1", until: "2026-12-04T00:00:00.000Z", recordedAt: at,
});

describe("groupUploads", () => {
  it("shows thirteen values sent one after another as one upload, newest period first", () => {
    // 2 Dec first, then 20 Nov to 1 Dec: the newest period was recorded first, as in the report.
    const days = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2026, 10, 20 + i)));
    const offers = days.reverse().map((d, i): UndoOffer => ({
      ...offer(1, new Date(Date.UTC(2026, 11, 3, 9, 0, i)).toISOString(), 100 + i), period: d.toISOString().slice(0, 10),
      periodLabel: `${d.getUTCDate()} ${d.getUTCMonth() === 10 ? "Nov" : "Dec"} 2026`,
    }));
    const items = groupUploads(offers);
    expect(items).toHaveLength(1);
    const [only] = items;
    expect(only?.kind).toBe("upload");
    if (only?.kind === "upload") {
      expect(only.offers).toHaveLength(13);
      expect(only.offers[0]?.period).toBe("2026-12-02");
      expect(only.range).toBe("20 Nov to 2 Dec 2026");
    }
  });
  it("keeps a value sent alone, and one sent much later, as its own line", () => {
    const items = groupUploads([offer(1, "2026-12-03T09:00:00.000Z"), offer(2, "2026-12-03T09:00:02.000Z"), offer(3, "2026-12-03T11:00:00.000Z")]);
    expect(items.map((i) => i.kind)).toEqual(["one", "upload"]);
  });
  it("is empty for nothing", () => expect(groupUploads([])).toEqual([]));
});

describe("periodRange", () => {
  it("says the year once, or twice when they differ", () => {
    expect(periodRange([offer(5, "x"), offer(9, "x")])).toBe("5 Nov to 9 Nov 2026");
    expect(periodRange([{ ...offer(5, "x"), periodLabel: "30 Dec 2025", period: "2025-12-30" }, offer(9, "x")])).toBe("30 Dec 2025 to 9 Nov 2026");
  });
});

describe("undoneWords", () => {
  it("counts what was and was not undone", () => {
    expect(undoneWords(13, 0, null)).toBe("Undone: 13 values.");
    expect(undoneWords(11, 2, "A period is locked.")).toBe("Undone: 11 values. 2 values could not be undone. A period is locked.");
    expect(undoneWords(0, 1, "Locked.")).toBe("1 value could not be undone. Locked.");
  });
});

describe("moreThanOffered", () => {
  it("never states a wrong number", () => {
    expect(moreThanOffered(13, 13)).toEqual({ more: 0, moreAtLeast: false });
    expect(moreThanOffered(70, 70)).toEqual({ more: 20, moreAtLeast: false });
    expect(moreThanOffered(300, 500)).toEqual({ more: 250, moreAtLeast: true });
  });
});
