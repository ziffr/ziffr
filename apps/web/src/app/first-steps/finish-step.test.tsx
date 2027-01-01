// The last screen of First Steps (GLOSSARY: First Steps): where to go on from, and what a Trial Workspace is told.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinishStep } from "./finish-step";

const trial = { days: 14, metrics: 10, people: 5, messagesPerDay: 100, releaseRecipients: 3, graceDays: 30, keeps: true, tips: { privacy: "/privacy" } };
const html = (more: Partial<Parameters<typeof FinishStep>[0]> = {}) => renderToStaticMarkup(<FinishStep to={null} onGo={() => {}} {...more} />);

describe("the last screen", () => {
  it("names the two menu entries and says nothing of a trial or a plan where there is none", () => {
    const page = html({ compare: "https://ziffr.net/pricing" });
    expect(page).toContain(">Metrics</strong>");
    expect(page).toContain(">Dashboards</strong>");
    expect(page).toContain("menu on the left");
    expect(page).toContain("bar at the bottom");
    expect(page).not.toMatch(/trial|plan|Free|Privacy/i);
  });

  it("says the trial, its last day, the Tips notice, and opens Compare plans in a new tab", () => {
    const page = html({ trial, ends: "15 January 2027", compare: "/settings/plan?view=plans" });
    expect(page).toContain("14-day Business trial");
    expect(page).toContain("Your trial ends on 15 January 2027. After that, continue");
    expect(html({ trial })).toContain("After 14 days, continue");
    expect(page).toContain('href="/privacy"');
    expect(page).toMatch(/<a href="\/settings\/plan\?view=plans" target="_blank"[^>]*>Compare plans/);
    expect(html({ trial })).not.toContain("Compare plans");
  });

  it("names its button after where it goes", () => {
    expect(html({ to: "7" })).toContain("Open dashboard");
    expect(html({ to: "team" })).toContain("Invite your team");
    expect(html({ to: "//evil.test" })).toContain("Open Ziffr");
  });
});
