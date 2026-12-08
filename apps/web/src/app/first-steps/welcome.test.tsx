// The welcome of First Steps (GLOSSARY: First Steps, Trial Workspace): the trial block only with a trial, with its numbers.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Welcome } from "./welcome";

const trial = { days: 21, metrics: 12, people: 4, messagesPerDay: 60, releaseRecipients: 3, graceDays: 5, keeps: false };
const html = (t: typeof trial | null) => renderToStaticMarkup(<Welcome trial={t} onStart={() => {}} />);

describe("Welcome", () => {
  it("welcomes without a trial block where there is no trial", () => {
    expect(html(null)).toContain("Set up my Ziffr");
    expect(html(null)).not.toContain("trial:");
    expect(html(null)).not.toContain("trying");
  });

  it("says the trial's numbers and that it is deleted after the grace days", () => {
    const page = html(trial);
    expect(page).toContain("Your free trial: 21 days");
    for (const n of [12, 4, 60]) expect(page).toContain(`>${n}</span>`);
    expect(page).toContain("5 days to download your numbers");
  });

  it("names Release Lists with their number, and not at all when a trial has none", () => {
    expect(html(trial)).toContain("up to 3 people outside your Workspace");
    expect(html({ ...trial, releaseRecipients: 0 })).not.toContain("Release Lists");
  });

  it("says a kept trial is kept", () => {
    expect(html({ ...trial, keeps: true })).toContain("your Workspace stays and nothing is deleted");
    expect(html({ ...trial, keeps: true })).not.toContain("before the Workspace is deleted");
  });
});
