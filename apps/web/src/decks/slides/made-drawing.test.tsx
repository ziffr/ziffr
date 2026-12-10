import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ReadDeck } from "@ziffr/core/deck-read";
import type { Metric, Theme } from "@ziffr/core/types";
import type { ViewPayload } from "@ziffr/core/view-links";

import { Presenter } from "@/app/decks/[id]/present/presenter";
import { DECK_DESIGNS } from "@ziffr/core/deck-drawing/designs";
import { DECK, SAMPLES, slideOf, THEMES } from "./check/samples";
import { drawLinkDeck, drawMadeDeck } from "./made-drawing";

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

  it("marks an exported slide that shows offered numbers, keeps the source name, and marks nothing on the screen or on a slide without them (spec 0100 ticket 5)", () => {
    const sample = SAMPLES.summary![0]!;
    const own = { ...slideOf("summary", { id: "sl_own" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const offeredSlide = { ...slideOf("summary", { ...sample.slide, id: "sl_off" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const base = read([theme]);
    const shown: ReadDeck = { ...base, deck: { ...base.deck, description: { ...base.deck.description, slides: [own, offeredSlide] } }, data: { ...base.data, ...sample.data, themes: [theme] } as ReadDeck["data"], offeredBy: { sl_off: "Alder, Birch" } };
    const sources = (d: ReturnType<typeof drawMadeDeck>) => d!.slides.map((s) => JSON.stringify(s));
    const exported = sources(drawMadeDeck(shown, "2026-11-30", { offeredExport: true }));
    expect(exported[1]).toContain("Offered by Alder, Birch");
    expect(exported[1]).toContain("may be withdrawn");
    expect(exported[0]).not.toContain("Offered");
    const onScreen = sources(drawMadeDeck(shown, "2026-11-30"));
    expect(onScreen[1]).toContain("Offered by Alder, Birch");
    expect(onScreen[1]).not.toContain("withdrawn");
  });

  it("marks an offered slide in a file under every design, keeps offered words off the cover, and does not list offered Metrics in About (spec 0100 ticket 5)", () => {
    const sample = SAMPLES.summary![0]!;
    const own = { ...slideOf("summary", { id: "sl_own" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const offeredSlide = { ...slideOf("summary", { ...sample.slide, id: "sl_off", headline: "Secret figure 12345 reached" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const about = { ...slideOf("about", { id: "sl_about" }), hidden: false, answers: [] } as ReadDeck["deck"]["description"]["slides"][number];
    const base = read([theme]);
    const slideMetrics = (offeredSlide as { metrics: number[] }).metrics;
    const offeredMetrics = ((sample.data as { metrics: Metric[] }).metrics).filter((m) => slideMetrics.includes(m.id));
    const withoutOffered = ((sample.data as { metrics: Metric[] }).metrics).filter((m) => !slideMetrics.includes(m.id));
    const manyBy = "Alder, Birch, Cedar, Dogwood, Elm, Fir, Gum, Hazel, Ivy, Juniper, Kauri, Larch, Maple, Nutmeg, Oak, Pine";
    for (const design of Object.keys(DECK_DESIGNS)) {
      const shown: ReadDeck = {
        ...base,
        deck: { ...base.deck, description: { ...base.deck.description, design, slides: [slide("cover"), own, offeredSlide, about] } as ReadDeck["deck"]["description"] },
        data: { ...base.data, ...(sample.data as object), metrics: withoutOffered, themes: [theme] } as ReadDeck["data"],
        offered: { metrics: offeredMetrics, series: {}, breakdowns: {} },
        offeredBy: { sl_off: manyBy },
      };
      const slides = drawMadeDeck(shown, "2026-11-30", { offeredExport: true })!.slides;
      const byId = (id: string) => JSON.stringify(slides.find((s) => s.id === id));
      expect(byId("sl_off"), design).toContain("Offered numbers, may be withdrawn");
      expect(byId("sl_own"), design).not.toContain("Offered numbers");
      expect(byId("sl_cover") + byId(slide("cover").id), design).not.toContain("Secret figure");
      for (const m of offeredMetrics) expect(byId("sl_about"), design).not.toContain(m.name);
    }
  });

  it("presents the slide it starts at, with its place named for those who cannot see it", () => {
    const drawing = drawMadeDeck(read([theme]), "2026-11-30")!;
    const html = renderToStaticMarkup(<Presenter name="Review" drawing={drawing} start={1} back="/decks" />);
    expect(html).toContain("Slide 2 of 2");
    expect(html).toContain('aria-label="Previous slide"');
  });
});
