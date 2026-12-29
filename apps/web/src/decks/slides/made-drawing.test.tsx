import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ReadDeck } from "@ziffr/core/deck-read";
import type { Metric, Theme } from "@ziffr/core/types";
import type { ViewPayload } from "@ziffr/core/view-links";

import { Presenter } from "@/app/decks/[id]/present/presenter";
import { DECK_DESIGNS } from "@ziffr/core/deck-drawing/designs";
import { DECK, SAMPLES, slideOf, THEMES } from "./check/samples";
import { drawLinkDeck, drawMadeDeck, drawMadeDeckFile } from "./made-drawing";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const theme: Theme = { id: 1, owner_id: "", name: "Light", ...THEMES["ziffr-light"]!, is_default: true, updated_at: "" };
const slide = (type: string, hidden = false) => ({ ...slideOf(type), hidden, answers: [] }) as ReadDeck["deck"]["description"]["slides"][number];
const read = (themes: Theme[], hidden = false): ReadDeck => ({
  deck: { id: 1, name: "Review", role: "owner", themeId: null, footer: null, description: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide("cover"), slide("about", hidden)] } },
  data: { ...DECK.data, themes },
  leftOut: 0,
  offeredGone: 0,
  tooMany: 0,
  offeredBy: {},
});

describe("a deck Ziffr made, drawn for the screen", () => {
  it("draws the slides it was given and leaves hidden ones out", () => {
    expect(drawMadeDeck(read([theme]), "2026-11-30")!.slides.map((s) => s.type)).toEqual(["cover", "about"]);
    expect(drawMadeDeck(read([theme], true), "2026-11-30")!.slides.map((s) => s.type)).toEqual(["cover"]);
  });

  it("dates the slides the Workspace's day, whatever day it is where the server stands", () => {
    expect(JSON.stringify(drawMadeDeck(read([theme]), "2027-01-01"))).toContain("1 January 2027");
  });

  it("writes the cover's period in the first Metric's rhythm, whatever other rhythms the deck mixes", () => {
    const shown = read([theme]);
    const metric = (id: number, period: string) => ({ id, slug: `m${id}`, name: `M${id}`, period, formula: null, total: null, sources: ["manual"], unit: "", unit_position: "after", decimals: 0, description: "", calculation_note: "" }) as unknown as Metric;
    const slides = [slide("cover"), { ...slide("definitions"), metrics: [1, 2] }];
    const data = { ...shown.data, metrics: [metric(1, "month"), metric(2, "week")], series: { m1: [{ period: "2026-10-01", value: 1 }], m2: [{ period: "2026-11-23", value: 1 }] } } as unknown as ReadDeck["data"];
    const words = JSON.stringify(drawMadeDeck({ ...shown, data, deck: { ...shown.deck, description: { ...shown.deck.description, slides } } }, "2026-12-02"));
    expect(words).toContain("October 2026");
    expect(words).not.toContain("November 2026");
  });

  it("draws nothing when the Workspace has no Theme", () => {
    expect(drawMadeDeck(read([]), "2026-11-30")).toBeNull();
  });

  it("draws a View Link's slides without a link into Ziffr or away from it, and says what is not shown", () => {
    const shown = read([theme]);
    const slides = [slide("cover"), { ...slide("definitions"), metrics: [1] }, slide("about")];
    // As the core sends it through a link: without a description or a Calculation Note.
    const metric = { id: 1, slug: "m1", name: "Visits", period: "month", description: "", calculation_note: "", formula: null, total: null, sources: ["manual"] } as unknown as Metric;
    const data = { ...shown.data, metrics: [metric], series: {} };
    const view = { type: "deck", id: 1, name: "Review", themeId: null, data, footer: null, asOf: "2026-03-04T23:30:00Z", document: { ...shown.deck.description, slides } } as ViewPayload;
    const drawing = drawLinkDeck(view, "2026-03-05")!;
    expect(drawing.slides.map((s) => s.type)).toEqual(["cover", "definitions", "about"]);
    const words = JSON.stringify(drawing);
    expect(words).toContain("Not shown through a View Link.");
    expect(words).not.toMatch(/No description|No calculation described|"href"/);
    // Dated the Workspace's day the numbers are from (already the 5th there, the 4th in UTC).
    expect(words).toContain("5 March 2026");
    expect(words).not.toContain("4 March 2026");
    const html = renderToStaticMarkup(<Presenter name="Review" drawing={drawing} start={0} note="Numbers as of 5 March" />);
    expect(html).toContain("Numbers as of 5 March");
    expect(html).not.toContain("Leave the presentation");
    expect(html).not.toContain("Download");
  });

  it("tells of downloaded files in Ziffr, and says nothing of them through a View Link", () => {
    const shown = read([theme]);
    expect(JSON.stringify(drawMadeDeck(shown, "2026-11-30"))).toContain("downloaded");
    const view = { type: "deck", id: 1, name: "Review", themeId: null, data: shown.data, footer: null, asOf: "2026-11-30T08:00:00Z", document: shown.deck.description } as ViewPayload;
    expect(JSON.stringify(drawLinkDeck(view, "2026-11-30"))).not.toContain("downloaded");
  });

  it("a member's saved file keeps the live offered numbers but marks nothing and names no source Workspace; the screen still says whose they are (owner decision 2026-12-10)", () => {
    const sample = SAMPLES.summary![0]!;
    const own = { ...slideOf("summary", { id: "sl_own" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const offeredSlide = { ...slideOf("summary", { ...sample.slide, id: "sl_off" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const about = { ...slideOf("about", { id: "sl_about" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const base = read([theme]);
    const slideMetrics = (offeredSlide as { metrics: number[] }).metrics;
    const offeredMetrics = ((sample.data as { metrics: Metric[] }).metrics).filter((m) => slideMetrics.includes(m.id));
    const withoutOffered = ((sample.data as { metrics: Metric[] }).metrics).filter((m) => !slideMetrics.includes(m.id));
    const sourceName = "Alder Holdings";
    for (const design of Object.keys(DECK_DESIGNS)) {
      const shown: ReadDeck = {
        ...base,
        deck: { ...base.deck, description: { ...base.deck.description, design, slides: [slide("cover"), own, offeredSlide, about] } as ReadDeck["deck"]["description"] },
        data: { ...base.data, ...(sample.data as object), metrics: withoutOffered, themes: [theme] } as ReadDeck["data"],
        offered: { metrics: offeredMetrics, series: {}, breakdowns: {} },
        offeredBy: { sl_off: sourceName },
      };
      const file = JSON.stringify(drawMadeDeckFile(shown, "2026-11-30"));
      expect(file, design).not.toMatch(/Offered by|Includes numbers offered|may be withdrawn|Alder/);
      // The live offered numbers are still drawn: the slide is there, not left out.
      expect(drawMadeDeckFile(shown, "2026-11-30")!.slides.map((x) => x.id), design).toContain("sl_off");
      // The screen is not a file: it still says whose numbers they are.
      expect(JSON.stringify(drawMadeDeck(shown, "2026-11-30")), design).toContain(`Offered by ${sourceName}`);
      // About these slides never lists an offered Metric by name.
      const aboutSlide = JSON.stringify(drawMadeDeckFile(shown, "2026-11-30")!.slides.find((x) => x.id === "sl_about"));
      for (const m of offeredMetrics) expect(aboutSlide, design).not.toContain(m.name);
    }
  });

  it("a View Link render names no source Workspace and carries no offered slide: it is given none (the core reads Not available, tested in offered-dashboards.db.test.ts)", () => {
    const view = { type: "deck", id: 1, name: "Review", themeId: null, data: read([theme]).data, footer: null, asOf: "2026-11-30T08:00:00Z", document: read([theme]).deck.description } as ViewPayload;
    expect(JSON.stringify(drawLinkDeck(view, "2026-11-30"))).not.toMatch(/Offered by|may be withdrawn/);
  });

  it("presents the slide it starts at, with its place named for those who cannot see it", () => {
    const drawing = drawMadeDeck(read([theme]), "2026-11-30")!;
    const html = renderToStaticMarkup(<Presenter name="Review" drawing={drawing} start={1} back="/decks" />);
    expect(html).toContain("Slide 2 of 2");
    expect(html).toContain('aria-label="Previous slide"');
  });
});
