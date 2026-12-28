// @vitest-environment node
// The one form that makes a Feed (spec 0130, option C; GLOSSARY: Feed): what it asks, and that a phone gets 44 px tap targets in one column.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/feed-actions", () => ({ createFeedWithSetup: vi.fn() }));
vi.mock("@/app/feed-template-actions", () => ({ downloadFeedTemplate: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const { NewFeedForm, scheduleOf, zoneGroups } = await import("./new-feed-form");

const { matching, tickShown } = await import("@/components/tick-all");

const props = { metrics: [{ id: 1, name: "Deals won" }, { id: 2, name: "Pipeline" }], workspaceZone: "Europe/Berlin", templates: [], makeTemplates: [], onClose: () => {}, canCancel: true };

describe("NewFeedForm", () => {
  const html = renderToStaticMarkup(<NewFeedForm {...props} />);
  it("asks for everything on one page with one Save", () => {
    for (const w of ["Name", "What sends the numbers", "An automation tool", "My own program or another Feed kit", "Metrics it may fill", "Deals won", "Pipeline", "How often it runs", "Create a key now and show it once", "Key name", "Until"]) expect(html).toContain(w);
    expect(html.match(/type="submit"/g)).toHaveLength(1);
    expect(html).toContain("Create Feed");
  });
  it("tells why Save is not possible yet", () => { expect(html).toContain("Name the Feed."); });
  it("is made for a phone: 44 px targets and a single column until sm", () => {
    expect(html).toContain("min-h-11");
    expect(html).toContain("max-md:h-11");
    expect(html).not.toMatch(/(?<!sm:)grid-cols-[2-9]/);
  });
  it("says there is no Metric to add when there is none", () => {
    expect(renderToStaticMarkup(<NewFeedForm {...props} metrics={[]} />)).toContain("You have no Metric to add yet");
  });
});

describe("Select all over the Metrics (tick-all)", () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, name: `Metric ${i + 1}` }));
  it("offers both buttons, and a filter only for a long list", () => {
    const long = renderToStaticMarkup(<NewFeedForm {...props} metrics={many} />);
    expect(long).toContain("Select all");
    expect(long).toContain("Select none");
    expect(long).toContain("Find a Metric");
    const short = renderToStaticMarkup(<NewFeedForm {...props} />);
    expect(short).toContain("Select all");
    expect(short).not.toContain("Find a Metric");
  });
  it("ticks what the filter shows, keeps earlier ticks and stops at the most allowed", () => {
    expect(matching(many, " metric 6 ").map((m) => m.id)).toEqual([6, 60]);
    expect(tickShown([99], [1, 2, 99])).toEqual([99, 1, 2]);
    expect(tickShown([99], many.map((m) => m.id), 50)).toHaveLength(50);
  });
});

describe("scheduleOf", () => {
  const base = { time: "06:30", every: 2, days: [1] };
  it("builds only what the kind needs", () => {
    expect(scheduleOf({ ...base, kind: "hourly" })).toEqual({ kind: "hourly" });
    expect(scheduleOf({ ...base, kind: "daily" })).toEqual({ kind: "daily", hour: 6, minute: 30 });
    expect(scheduleOf({ ...base, kind: "days" })).toEqual({ kind: "days", every: 2, hour: 6, minute: 30 });
    expect(scheduleOf({ ...base, kind: "weekdays" })).toEqual({ kind: "weekdays", days: [1], hour: 6, minute: 30 });
  });
  it("is not complete without a time, a count in range or a weekday", () => {
    expect(scheduleOf({ ...base, kind: "daily", time: "" })).toBeNull();
    expect(scheduleOf({ ...base, kind: "days", every: 40 })).toBeNull();
    expect(scheduleOf({ ...base, kind: "weekdays", days: [] })).toBeNull();
  });
});

describe("zoneGroups", () => {
  it("groups the zones by region, with UTC under Other first", () => {
    expect(zoneGroups(["UTC", "Europe/Berlin", "Africa/Cairo", "Europe/Paris"])).toEqual([["Other", ["UTC"]], ["Africa", ["Africa/Cairo"]], ["Europe", ["Europe/Berlin", "Europe/Paris"]]]);
  });
  it("shows the zone select as groups and no inner scroll box for the Metrics", () => {
    const html = renderToStaticMarkup(<NewFeedForm {...props} />);
    expect(html).toContain("<optgroup");
    expect(html).not.toContain("overflow-y-auto");
    expect(html).not.toContain("max-h-");
  });
});
