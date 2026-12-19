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

  describe("in the large view", () => {
    it("sizes the gauge, the words and the bar from the card's widget scale, so a small card is unchanged", () => {
      const g = renderToStaticMarkup(<GoalTile metric={metric} data={data()} scaleAs="gauge" />);
      expect(g).toContain("w-[calc(9rem*var(--widget-scale,1))]");
      expect(g).toContain("calc(1.125rem*var(--widget-scale,1))");
      expect(g).toContain("@[40rem]:justify-center");
      expect(g).toContain("w-[100px]");
      const b = renderToStaticMarkup(<GoalTile metric={metric} data={data()} />);
      expect(b).toContain("h-[calc(0.625rem*var(--widget-scale,1))]");
    });
  });

  describe("as a gauge (spec 0124)", () => {
    const gauge = (m: object = metric, d: object = data()) => renderToStaticMarkup(<GoalTile metric={m as never} data={d as never} scaleAs="gauge" />);
    it("draws one segment per Step, the needle on the latest Step and the Step in words", () => {
      const html = gauge();
      expect(html).toContain('data-testid="scale-gauge"');
      expect(html.match(/<path[^>]*data-tone=/g)).toHaveLength(3);
      expect(html.match(/data-current="true"/g)).toHaveLength(1);
      expect(html).toContain('data-testid="scale-gauge-needle"');
      expect(html).not.toContain('data-testid="scale-bar"');
      expect(html).toContain("Gauge, worst to best: Off, Mid, On. Now: On.");
      expect(html).toContain("Last 2027-01: Off");
    });
    it("ticks the target Step", () => {
      expect(gauge({ ...(metric as object), target_min: 2, target_max: null })).toContain('data-testid="scale-gauge-target"');
      expect(gauge()).not.toContain('data-testid="scale-gauge-target"');
    });
    it("draws a grey arc with no needle and says so with no check-in", () => {
      const html = gauge(metric, data({ series: {} }));
      expect(html).toContain("No check-in yet");
      expect(html).not.toContain("scale-gauge-needle");
      expect(html).not.toContain('data-current="true"');
      expect(html.match(/data-tone="neutral"/g)).toHaveLength(3);
    });
    it("draws a grey arc and Not applicable in words for a period answered so", () => {
      const html = gauge(metric, data({ series: { mood: [{ period: "2027-01", value: 1 }, { period: "2027-02", value: -1 }] } }));
      expect(html).toContain("Not applicable");
      expect(html).not.toContain("scale-gauge-needle");
    });
    it("writes '4 of 5' where the Steps have no words", () => {
      const five = { ...(metric as object), scale: [1, 2, 3, 4, 5].map((n) => ({ label: String(n), value: n })) };
      const html = gauge(five, data({ series: { mood: [{ period: "2027-01", value: 4 }] } }));
      expect(html).toContain("4 of 5");
    });
    it("draws a hostile Step label as text, never as markup", () => {
      const evil = { ...(metric as object), scale: [{ label: "<img src=x onerror=1>", value: 1 }, { label: "<b>m</b>", value: 2 }, { label: "<script>1</script>", value: 3 }] };
      const html = gauge(evil);
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<b>m");
      expect(html).not.toContain("<script>1");
      expect(html).toContain("&lt;script&gt;");
    });
    it("keeps the bar for a Yes/No Rating", () => {
      const yesNo = { ...(metric as object), scale: [{ label: "No", value: 1 }, { label: "Yes", value: 2 }] };
      const html = gauge(yesNo, data({ series: { mood: [{ period: "2027-01", value: 2 }] } }));
      expect(html).toContain('data-testid="scale-bar"');
      expect(html).not.toContain("scale-gauge");
    });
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
