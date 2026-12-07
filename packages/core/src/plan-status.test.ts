// The words of the "Activating your plan" page (GLOSSARY: plan, Feature Access).
import { describe, expect, it } from "vitest";
import { activatingWords } from "./activating-words";

const active = { active: true, size: "Team", endsAt: "2027-01-24T00:00:00Z" };

describe("activatingWords", () => {
  it("says the plan is active and links on", () => {
    const w = activatingWords({ status: active, trial: false, gaveUp: false });
    expect(w.headline).toBe("Your plan is active");
    expect(w.showLink).toBe(true);
    expect(w.lines.join(" ")).not.toMatch(/paid|card/i);
  });
  it("says trial, never paid, and names the card charge, with a date only when Feature Access carries one", () => {
    const w = activatingWords({ status: active, trial: true, gaveUp: false });
    expect(w.headline).toBe("Your 14-day trial is active");
    expect(w.lines.join(" ")).toContain("24 January 2027");
    expect(w.lines.join(" ")).toContain("Your card is charged when the trial ends, unless you cancel before.");
    expect(w.headline + w.lines.join(" ")).not.toMatch(/paid/i);
    const none = activatingWords({ status: { ...active, endsAt: null }, trial: true, gaveUp: false });
    expect(none.lines.join(" ")).not.toMatch(/\d{4}|until/);
  });
  it("waits, then gives up after a minute without a purchase", () => {
    expect(activatingWords({ status: { active: false, size: null, endsAt: null }, trial: false, gaveUp: false })).toMatchObject({ headline: "Activating your plan", showLink: false });
    const w = activatingWords({ status: null, trial: false, gaveUp: true });
    expect(w.lines.join(" ")).toBe("Your plan can take a few minutes. You do not need to pay again. We tell you by email when it is ready.");
    expect(w.showLink).toBe(false);
  });
  it("shows the active state even after giving up, when the plan has arrived late", () => {
    expect(activatingWords({ status: active, trial: false, gaveUp: true }).headline).toBe("Your plan is active");
  });
});
