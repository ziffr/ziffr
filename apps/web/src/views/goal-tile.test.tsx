// The Goal tile draws a Rating's title, Owner, Step with its tone, the note extract and a trend; labels and notes only as text (spec 0122).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GoalTile } from "./goal-tile";

const scale = [{ label: "Off", value: 1 }, { label: "Mid", value: 2 }, { label: "On", value: 3 }, { label: "Not applicable", value: null }];
const metric = { id: 7, name: "Team mood", slug: "mood", kind: "rating", scale, polarity: "higher", owner_id: "p1" } as never;
const data = (o: object = {}) => ({ metrics: [metric], series: { mood: [{ period: "2027-01", value: 1 }, { period: "2027-02", value: -1 }, { period: "2027-03", value: 3 }] }, people: [{ id: "p1", name: "Ada" }], goals: { 7: { note: "Going well." } }, ...o }) as never;

describe("GoalTile", () => {
  it("shows title, owner, Step, tone, note and trend, leaving Not applicable out", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data()} />);
    expect(html).toContain("Team mood");
    expect(html).toContain("Ada");
    expect(html).toContain(">On<");
    expect(html).toContain('data-tone="good"');
    expect(html).toContain("Going well.");
    expect(html).toContain("Last 2 periods: Off, On");
  });
  it("draws untrusted words as text, never as markup", () => {
    const html = renderToStaticMarkup(<GoalTile metric={{ ...(metric as object), name: "<img src=x onerror=1>" } as never} data={data({ goals: { 7: { note: "<b>x</b>" } } })} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>x");
  });
  it("says so with no check-in, and draws the empty bar with its end labels", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data({ series: {} })} />);
    expect(html).toContain("No check-in yet");
    expect(html).toContain("scale-bar");
    expect(html).not.toContain('data-current="true"');
    expect(html).toContain(">Off<");
    expect(html).toContain(">On<");
  });
  it("rings the current Step on the bar and names the Step before", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data()} />);
    expect(html.match(/data-current="true"/g)).toHaveLength(1);
    expect(html).toContain("Scale, worst to best: Off, Mid, On. Now: On.");
    expect(html).toContain("Last 2027-01: Off");
  });
  it("says Not applicable for a period answered so, with no ring and no meaning line", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data({ series: { mood: [{ period: "2027-01", value: 1 }, { period: "2027-02", value: -1 }] } })} />);
    expect(html).toContain("Not applicable");
    expect(html).not.toContain('data-current="true"');
    expect(html).toContain("Last 2027-01: Off");
  });
  it("marks the Target Step and says Target met or Below target, read from the Metric it is given (so a frozen copy keeps its own)", () => {
    const met = renderToStaticMarkup(<GoalTile metric={{ ...(metric as object), target_min: 2, target_max: null } as never} data={data()} />);
    expect(met).toContain('data-testid="scale-target"');
    expect(met).toContain("Target: Mid or better");
    expect(met).toContain("Target met");
    const below = renderToStaticMarkup(<GoalTile metric={{ ...(metric as object), target_min: 2, target_max: null } as never} data={data({ series: { mood: [{ period: "2027-01", value: 1 }] } })} />);
    expect(below).toContain("Below target");
    expect(renderToStaticMarkup(<GoalTile metric={metric} data={data()} />)).not.toContain("Target:");
  });

  it("draws the Step bar, with the Steps' words at both ends, even for the old gauge setting", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data()} {...({ scaleAs: "gauge" } as object)} />);
    expect(html).toContain('data-testid="scale-bar"');
    expect(html).not.toContain("scale-gauge");
    expect(html).toContain("h-[calc(0.625rem*var(--widget-scale,1))]");
  });

  it("says Not applicable when the page flags the latest answer, though the series leave it out", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data({ series: { mood: [{ period: "2027-01", value: 1 }, { period: "2027-02", value: 3 }] }, goals: { 7: { note: null, period: "2027-03", na: true } } })} />);
    expect(html).toContain("Not applicable");
    expect(html).toContain('data-tone="neutral"');
    expect(html).not.toContain('data-current="true"');
    expect(html).not.toContain("No check-in yet");
    expect(html).toContain("Last 2027-02: On");
  });
  it("says Not applicable with no other answer, and not for a Rating without the flag", () => {
    const flagged = renderToStaticMarkup(<GoalTile metric={metric} data={data({ series: {}, goals: { 7: { note: null, period: "2027-03", na: true } } })} />);
    expect(flagged).toContain("Not applicable");
    expect(flagged).not.toContain("No check-in yet");
    expect(renderToStaticMarkup(<GoalTile metric={metric} data={data({ series: {}, goals: { 7: { note: null } } })} />)).toContain("No check-in yet");
  });
  it("leaves its own name line out when the frame header already says it, and keeps the name for screen readers", () => {
    const html = renderToStaticMarkup(<GoalTile metric={metric} data={data()} nameInFrame />);
    expect(html).not.toContain("font-semibold text-foreground\">Team mood");
    expect(html).toContain('aria-label="Team mood"');
    expect(html).toContain(">On<");
    expect(renderToStaticMarkup(<GoalTile metric={metric} data={data()} />)).toContain("font-semibold text-foreground\">Team mood");
  });
});
