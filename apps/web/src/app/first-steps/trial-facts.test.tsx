// The trial's facts of First Steps (GLOSSARY: First Steps, Trial Workspace): the trial's numbers and what follows it.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TrialFacts } from "./trial-facts";

const trial = { days: 21, metrics: 12, people: 4, messagesPerDay: 60, releaseRecipients: 3, graceDays: 5, keeps: false };
const html = (t: typeof trial) => renderToStaticMarkup(<TrialFacts trial={t} />);

describe("TrialFacts", () => {
  it("says the trial's numbers and that it is deleted after the grace days", () => {
    const page = html(trial);
    expect(page).toContain("You are on a free 21-day Business trial, no card needed");
    for (const n of [12, 4, 60]) expect(page).toContain(`>${n}</span>`);
    expect(page).toContain("5 days to download your numbers");
    expect(page).toContain("continue on a paid Business plan and keep all features.");
    expect(page).not.toContain("on Free");
  });

  it("names Release Lists with their number, and not at all when a trial has none", () => {
    expect(html(trial)).toContain("up to 3 people outside your Workspace");
    expect(html({ ...trial, releaseRecipients: 0 })).not.toContain("Release Lists");
  });

  it("says a kept trial is kept", () => {
    expect(html({ ...trial, keeps: true })).toContain("your Workspace stays and nothing is deleted");
    expect(html({ ...trial, keeps: true })).not.toContain("before the Workspace is deleted");
    expect(html({ ...trial, keeps: true })).toContain("keep all features, or on Free:");
  });
});
