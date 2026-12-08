// The words of the Workspace Limit (GLOSSARY: Workspace Limit) for 0, 1 and more days over it: with none, nothing
// about days is said.
import { describe, expect, it } from "vitest";
import { limitRefusal } from "./workspace-limits";
import { noticeWords, overLimitBanner, type Usage } from "./workspace-usage";

const next = "2027-01-01T00:00:00Z";
const usage = (graceDays: number): Usage => ({
  metrics: 11, limit: 10, label: "Free", room: 11, overSince: next, graceEnds: next, waiting: true, nextGraceOn: next, graceDays, next: null,
});
const words = (days: number) => [
  limitRefusal(11, { metrics: 10, label: "Free" }, new Date(next), days),
  overLimitBanner(usage(days))!,
  noticeWords("ended", usage(days)).text,
];

describe("the days over the limit in words", () => {
  it("says nothing about days when there are none, and what to do", () => {
    for (const text of [...words(0), noticeWords("started", usage(0)).text]) {
      expect(text).not.toMatch(/\bdays?\b|possible from/);
      expect(text).toMatch(/Archive/);
    }
  });
  it("uses the singular for 1 day", () => {
    const [refusal, banner, mail] = words(1);
    expect(refusal).toContain("had its 1 day over the limit recently; the next one is possible from 1 January 2027.");
    expect(banner).toContain("the next 1 day over the limit is possible from");
    expect(mail).toContain("The 1 day over the limit has ended.");
  });
  it("keeps the words for more days", () => {
    const [refusal, banner, mail] = words(14);
    expect(refusal).toContain("had its 14 days over the limit recently; the next ones are possible from");
    expect(banner).toContain("the next 14 days over the limit are possible from");
    expect(mail).toContain("The 14 days over the limit have ended.");
  });
});
