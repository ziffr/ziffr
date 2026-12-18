// The Step timeline of a Rating (GLOSSARY: Rating, Scale, Step): Steps by height in their tone, Not applicable hollow and never a height, gaps for no check-in.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { scaleView } from "@ziffr/core/scale-view";
import { RatingTimeline, timelineColumns } from "./rating-timeline";

const STATUS = [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }];
const TEN = Array.from({ length: 10 }, (_, i) => ({ label: `Level ${i + 1}`, value: i + 1 }));
const words = { short: (p: string) => `w${p.slice(-2)}`, long: (p: string) => `Week of ${p}` };
const view = scaleView(STATUS, "higher");
const A = "2026-01-05", B = "2026-01-12", C = "2026-01-19", D = "2026-01-26";

describe("timelineColumns", () => {
  it("puts each Step at its height and leaves a gap where nothing was checked in", () => {
    const cols = timelineColumns(view, [{ period: A, value: 1 }, { period: C, value: 4 }], "week", words);
    expect(cols.map((c) => c.state)).toEqual(["step", "none", "step"]);
    expect(cols[0]!.at).toBe(0);
    expect(cols[2]!.at).toBe(1);
    expect(cols[1]!.at).toBeNull();
    expect(cols[2]!.words).toContain("Done");
  });
  it("never gives Not applicable (-1) a height", () => {
    const cols = timelineColumns(view, [{ period: A, value: 2 }, { period: B, value: -1 }, { period: C, value: 3 }], "week", words);
    expect(cols[1]).toMatchObject({ state: "na", at: null, step: null });
    expect(cols.filter((c) => c.at !== null)).toHaveLength(2);
    expect(cols[1]!.words).toContain("Not applicable");
  });
  it("shows at most twelve periods, ending at the latest check-in", () => {
    const vals = Array.from({ length: 20 }, (_, i) => ({ period: new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10), value: 1 + (i % 4) }));
    const cols = timelineColumns(view, vals, "week", words);
    expect(cols).toHaveLength(12);
    expect(cols.at(-1)!.period).toBe(vals.at(-1)!.period);
  });
  it("is empty without check-ins", () => {
    expect(timelineColumns(view, [], "week", words)).toEqual([]);
  });
});

describe("RatingTimeline", () => {
  const cols = timelineColumns(view, [{ period: A, value: 2 }, { period: B, value: -1 }, { period: D, value: 4 }], "week", words);
  const html = renderToStaticMarkup(<RatingTimeline view={view} columns={cols} />);
  it("is one picture with a spoken line listing periods and Steps", () => {
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="Check-ins over time[^"]*At risk[^"]*Not applicable[^"]*no check-in[^"]*Done/);
  });
  it("draws one dot per Step in its tone and one hollow marker for Not applicable", () => {
    expect(html.match(/data-tone=/g)).toHaveLength(2);
    expect(html.match(/data-testid="timeline-na"/g)).toHaveLength(1);
    expect(html).toContain("border-muted-foreground");
  });
  it("names the Steps on the axis for a short Scale and only the ends for a long one", () => {
    expect(html).toContain("Off track");
    const long = scaleView(TEN, "higher");
    const h2 = renderToStaticMarkup(<RatingTimeline view={long} columns={timelineColumns(long, [{ period: A, value: 5 }, { period: B, value: 9 }], "week", words)} />);
    expect(long.many).toBe(true);
    expect(h2).not.toContain("Level 5</span>");
  });
  it("has no sideways scroll: columns shrink", () => {
    expect(html).not.toContain("overflow-x");
    expect(html).toContain("min-w-0 flex-1");
  });
});

describe("the target on the timeline", () => {
  it("draws a faint band at the target Step and says it in the text for the chart", () => {
    const cols = timelineColumns(view, [{ period: A, value: 1 }, { period: B, value: 4 }], "week", words);
    const html = renderToStaticMarkup(<RatingTimeline view={view} columns={cols} target={{ at: 2 / 3, words: "On track or better" }} />);
    expect(html).toContain('data-testid="timeline-target"');
    expect(html).toContain("Target: On track or better.");
  });
  it("draws nothing without a target", () => {
    const cols = timelineColumns(view, [{ period: A, value: 1 }], "week", words);
    expect(renderToStaticMarkup(<RatingTimeline view={view} columns={cols} />)).not.toContain("timeline-target");
  });
});
