// The pure parts of Showcase expiry and the nightly reset (spec 0101 decisions 24 and 26): the warning line, the wall clock of the
// owner's time zone and the window after the quiet hour.
import { describe, expect, it } from "vitest";
import { inNightlyWindow, wallClock } from "./showcase-expiry";
import { expiryWarning } from "./showcase-service";

const at = (days: number) => new Date(Date.UTC(2027, 5, 1) + days * 86_400_000).toISOString();
const now = new Date(Date.UTC(2027, 5, 1));

describe("the warning line", () => {
  it("says nothing before the last seven days, then says how long is left and what to do", () => {
    expect(expiryWarning(at(30), now)).toBeNull();
    expect(expiryWarning(at(8), now)).toBeNull();
    expect(expiryWarning(at(7), now)).toMatch(/ends in 7 days/);
    expect(expiryWarning(at(3) , now)).toMatch(/ends in 3 days/);
    expect(expiryWarning(at(0.5), now)).toMatch(/within a day/);
    expect(expiryWarning(at(-1), now)).toMatch(/has ended/);
  });
  it("names no email: the warning is where the Builder already looks", () => {
    expect(expiryWarning(at(2), now)).not.toMatch(/mail/i);
  });
});

describe("the owner's quiet hour", () => {
  it("reads the wall clock of a time zone, with its own day", () => {
    const t = new Date(Date.UTC(2027, 0, 10, 23, 30));
    expect(wallClock(t, "UTC")).toEqual({ day: "2027-01-10", hour: 23 });
    expect(wallClock(t, "Europe/Berlin")).toEqual({ day: "2027-01-11", hour: 0 });
    expect(wallClock(t, "America/Los_Angeles")).toEqual({ day: "2027-01-10", hour: 15 });
  });
  it("opens the window at the quiet hour and closes it six hours later, across midnight too", () => {
    expect(inNightlyWindow(3, 3)).toBe(true);
    expect(inNightlyWindow(8, 3)).toBe(true);
    expect(inNightlyWindow(9, 3)).toBe(false);
    expect(inNightlyWindow(2, 3)).toBe(false);
    expect(inNightlyWindow(1, 22)).toBe(true);
    expect(inNightlyWindow(5, 22)).toBe(false);
  });
});
