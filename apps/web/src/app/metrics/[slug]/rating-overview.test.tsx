// A Rating's Overview blocks (GLOSSARY: Rating, Scale, Step, Check-in): the Step with its Scale, Not applicable, no check-in, a long Scale and the list.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { scaleView } from "@ziffr/core/scale-view";
import { RatingHistory, RatingLatest, noteReadFor, ratingBlocks } from "./rating-overview";

const STATUS = [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }];
const TEN = Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
const status = scaleView(STATUS, "higher");
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("RatingLatest", () => {
  it("shows the Step as a word, rings it on the bar and marks it in the legend", () => {
    const html = renderToStaticMarkup(<RatingLatest view={status} latest={{ label: "Week 50", value: 3 }} before={{ label: "Week 49", value: 2 }} />);
    expect(text(html)).toContain("Latest, Week 50");
    expect(text(html)).toContain("On track");
    expect(html.match(/data-current="true"/g)).toHaveLength(2); // the ringed segment and its legend line
    expect(text(html)).toContain("· now");
    expect(text(html)).toContain("Was At risk in Week 49");
    expect(text(html)).not.toMatch(/Set a target|Breakdown|Change vs/);
  });
  it("draws the quiet Add note link only when given one", () => {
    const latest = { label: "Week 50", value: 3 };
    const html = renderToStaticMarkup(<RatingLatest view={status} latest={latest} before={null} addNote={{ href: "/metrics/x/2026-12-07#notes", label: "Week 50" }} />);
    expect(text(html)).toContain("Add note on Week 50");
    expect(renderToStaticMarkup(<RatingLatest view={status} latest={latest} before={null} />)).not.toContain("Add note");
  });
  it("says Not applicable with no ring", () => {
    const html = renderToStaticMarkup(<RatingLatest view={status} latest={{ label: "Week 50", value: -1 }} before={null} />);
    expect(text(html)).toContain("Not applicable");
    expect(html).not.toContain('data-current="true"');
    expect(html).not.toContain("rating-before");
  });
  it("with no check-in shows the empty bar, the legend and the button only when given", () => {
    const none = renderToStaticMarkup(<RatingLatest view={status} latest={null} before={null} />);
    expect(text(none)).toContain("No check-in yet.");
    expect(none.match(/<li/g)).toHaveLength(4);
    expect(none).not.toContain("<button");
    const given = renderToStaticMarkup(<RatingLatest view={status} latest={null} before={null} checkIn={<button>Check in</button>} />);
    expect(given).toContain("<button>Check in</button>");
  });
  it("names a long Scale as 7 of 10 and lists only its ends", () => {
    const html = renderToStaticMarkup(<RatingLatest view={scaleView(TEN, "higher")} latest={{ label: "Week 50", value: 7 }} before={null} />);
    expect(text(html)).toContain("7 of 10");
    expect(html).not.toContain("scale-legend");
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(text(html)).toMatch(/1 = [\s\S]*10 = /);
  });
});

describe("RatingHistory", () => {
  it("lists periods with their Step and the first sentence of the note", () => {
    const t = text(renderToStaticMarkup(<RatingHistory view={status} rows={[{ label: "Week 50", value: 3, note: "Shipped it. Then rested." }, { label: "Week 49", value: -1 }]} />));
    expect(t).toContain("On track");
    expect(t).toContain("Shipped it.");
    expect(t).not.toContain("Then rested");
    expect(t).toContain("Not applicable");
  });
  it("draws nothing without check-ins", () => {
    expect(renderToStaticMarkup(<RatingHistory view={status} rows={[]} />)).toBe("");
  });
});

describe("a Rating's Target (Targets for Ratings)", () => {
  const words = { period: (p: string) => `W ${p}`, short: (p: string) => p, unapproved: () => undefined };
  const html = (m: object, values: { period: string; value: number }[]) => {
    const blocks = ratingBlocks({ scale: STATUS, polarity: "higher", period: "week", ...m }, words, values, {}, undefined);
    return renderToStaticMarkup(<>{blocks.latest}{blocks.history}</>);
  };
  it("marks the target Step on the bar and in the legend, and says Target met in words", () => {
    const out = html({ target_min: 3 }, [{ period: "a", value: 4 }]);
    expect(out).toContain('data-testid="scale-target"');
    expect(text(out)).toContain("Target: On track or better");
    expect(text(out)).toContain("Target met");
    expect(text(out)).toContain("· target");
  });
  it("says Below target when the latest Step is short of it", () => {
    expect(text(html({ target_min: 3 }, [{ period: "a", value: 2 }]))).toContain("Below target");
  });
  it("judges nothing for Not applicable, but still shows the target", () => {
    const out = text(html({ target_min: 3 }, [{ period: "a", value: -1 }]));
    expect(out).toContain("Target: On track or better");
    expect(out).not.toMatch(/Target met|Below target/);
  });
  it("shows nothing about a target when there is none", () => {
    const out = html({}, [{ period: "a", value: 2 }]);
    expect(out).not.toContain("scale-target");
    expect(text(out)).not.toContain("Target:");
  });
  it("words a lower-is-better target as or lower", () => {
    expect(text(html({ polarity: "lower", target_max: 2 }, [{ period: "a", value: 1 }]))).toContain("Target: At risk or lower");
  });
});

describe("what a Rating's page leaves out", () => {
  it("leaves a Number Metric's notes read as they were", () => {
    const rows = [{ id: 4, period_start: "2026-01-01" }];
    expect(noteReadFor({ kind: "number" }, [], rows)).toEqual({ history: false, rows, points: [] });
  });
  it("reads the notes of a Rating's last eight check-ins", () => {
    const points = Array.from({ length: 10 }, (_, i) => ({ period: `2026-01-${String(i + 1).padStart(2, "0")}`, value: 2 }));
    expect(noteReadFor({ kind: "rating" }, points, []).rows).toHaveLength(8);
  });
  it("draws the latest Step and the list from the values and the notes it is given", () => {
    const blocks = ratingBlocks({ scale: STATUS, polarity: "higher", period: "week" }, { period: (p) => `W ${p}`, short: (p) => p, unapproved: () => undefined }, [{ period: "a", value: 2 }, { period: "b", value: 4 }], { b: [{ words: "Done at last. Yes." }] }, undefined);
    const html = text(renderToStaticMarkup(<>{blocks.latest}{blocks.history}</>));
    expect(html).toContain("Latest, W b");
    expect(html).toContain("Was At risk in W a");
    expect(html).toContain("Done at last.");
  });
});
