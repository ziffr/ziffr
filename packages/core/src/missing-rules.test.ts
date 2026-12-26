// When a Send Snapshot step goes out, and what a stored "What was missing" may hold (spec 0139).
import { describe, expect, it } from "vitest";
import { cleanWhen, isComplete, keptMissing, latestSend, nextSlot, sendAnywayDay, sendsNow } from "./missing-rules";

describe("when a Send Snapshot step goes out", () => {
  const monday = { weekday: 1, time: "08:00" };
  it("takes a weekday and a full hour only", () => {
    expect(cleanWhen(monday)).toEqual(monday);
    for (const bad of [null, "x", { weekday: 0, time: "08:00" }, { weekday: 8, time: "08:00" }, { weekday: 1, time: "08:30" }, { weekday: 1, time: "24:00" }, { weekday: 1 }]) expect(cleanWhen(bad)).toBeNull();
  });
  it("finds the next set moment, this one included", () => {
    expect(nextSlot(monday, "2026-11-02T08:00")).toBe("2026-11-02T08:00");
    expect(nextSlot(monday, "2026-11-02T08:01")).toBe("2026-11-09T08:00");
    expect(nextSlot(monday, "2026-11-04T00:00")).toBe("2026-11-09T08:00");
  });
  it("sends anyway on the working day, or on the first set day from then", () => {
    // October 2026 ends on a Saturday: working day 5 is Friday 6 November.
    expect(sendAnywayDay("2026-10-31", 5)).toBe("2026-11-06");
    expect(latestSend("2026-10-31", { sendAnyway: 5 })).toBe("2026-11-06");
    expect(latestSend("2026-10-31", { sendAnyway: 5, when: monday })).toBe("2026-11-09");
    expect(latestSend("2026-10-31", {})).toBeNull();
  });
  it("waits until all is in, for the set day, or for the day it sends anyway", () => {
    expect(sendsNow("2026-10-31", {}, null, "2026-12-31T09:00")).toBe(false);
    expect(sendsNow("2026-10-31", {}, "2026-11-03T10:00", "2026-11-03T10:00")).toBe(true);
    expect(sendsNow("2026-10-31", { when: monday }, "2026-11-03T10:00", "2026-11-08T23:00")).toBe(false);
    expect(sendsNow("2026-10-31", { when: monday }, "2026-11-03T10:00", "2026-11-10T03:00")).toBe(true);
    expect(sendsNow("2026-10-31", { sendAnyway: 5 }, null, "2026-11-05T23:00")).toBe(false);
    expect(sendsNow("2026-10-31", { sendAnyway: 5 }, null, "2026-11-06T00:00")).toBe(true);
  });
});

describe("what a stored Snapshot says was missing", () => {
  it("is nothing for one taken before this was kept", () => {
    for (const old of [null, undefined]) expect(keptMissing(old)).toBeNull();
    expect(isComplete(null)).toBe(true);
    expect(isComplete({ values: [], tasks: [], questions: [4] })).toBe(false);
  });
});
