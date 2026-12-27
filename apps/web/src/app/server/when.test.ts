import { describe, expect, it } from "vitest";
import { consoleTime } from "./when";

describe("consoleTime", () => {
  it("writes the console's two shapes in the Workspace's time zone", () => {
    expect(consoleTime("2026-12-26 08:41 UTC", "Europe/Berlin")).toBe("26 Dec 2026, 09:41");
    expect(consoleTime("2026-12-26T23:30:05Z", "UTC")).toBe("26 Dec 2026, 23:30");
  });
  it("shows any other shape as it is", () => {
    for (const other of ["", "yesterday", "2026-12-26", "2026-13-45 99:99 UTC", "26.12.2026 08:41"]) expect(consoleTime(other, "UTC")).toBe(other);
  });
});
