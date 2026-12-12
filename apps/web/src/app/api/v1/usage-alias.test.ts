// GET /installation/usage, Starter Kit alias (spec 0113 ticket 7): the response shape keeps the old fields and lists the new.
import { describe, expect, it } from "vitest";
import { UsageResponse } from "./schemas";

const day = { day: "2026-11-19", workspaces: 12, packs_installed: 5, packs: [{ id: "sales-basics", installs: 5 }], withheld: [] };

describe("UsageResponse: starter_kits alias", () => {
  it("returns the old fields byte-identical when the alias is absent", () => {
    expect(JSON.stringify(UsageResponse.parse({ days: [day] }))).toBe(JSON.stringify({ days: [day] }));
  });
  it("lets the alias through next to the old fields", () => {
    const out = UsageResponse.parse({ days: [{ ...day, starter_kits: day.packs, starter_kits_installed: 5 }] });
    expect(out.days[0]).toMatchObject({ packs: day.packs, starter_kits: day.packs, packs_installed: 5, starter_kits_installed: 5 });
  });
});
