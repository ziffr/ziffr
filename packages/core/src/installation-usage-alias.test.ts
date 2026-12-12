// Installation Usage, Starter Kit alias (spec 0113 ticket 7): `starter_kits` and `starter_kits_installed` answer next to
// `packs` and `packs_installed`, with the same content and under the same small-number rule. No database needed.
import { describe, expect, it } from "vitest";
import { usageDayView } from "./installation-usage";

const big = { workspaces: 9, workspaces_trial: 3, workspaces_free: 3, workspaces_paid: 3, metrics: 9, packs_installed: 6, packs: [{ id: "starter-pack", installs: 4 }, { id: "tiny-pack", installs: 2 }] };

describe("usageDayView: the starter_kits alias", () => {
  it("carries the old fields unchanged and the new ones with the same content", () => {
    const d = usageDayView("2026-11-01", big);
    expect(d.packs).toEqual([{ id: "starter-pack", installs: 4 }]);
    expect(d.packs_installed).toBe(6);
    expect(d.starter_kits).toEqual(d.packs);
    expect(d.starter_kits_installed).toBe(6);
    expect(d.withheld).toEqual(["packs"]);
  });
  it("is a copy: changing one does not change the other", () => {
    const d = usageDayView("2026-11-01", big);
    expect(d.starter_kits).not.toBe(d.packs);
  });
  it("is absent exactly where the old field is absent (fewer than 3 Workspaces; no stored Starter Kits)", () => {
    const small = usageDayView("2026-11-01", { ...big, workspaces: 2 });
    expect(small.packs).toBeUndefined();
    expect(small.starter_kits).toBeUndefined();
    const none = usageDayView("2026-11-01", { workspaces: 9, metrics: 1 });
    expect("packs" in none).toBe(false);
    expect("starter_kits" in none).toBe(false);
    expect("starter_kits_installed" in none).toBe(false);
  });
  it("never names a Starter Kit the old field does not name", () => {
    const d = usageDayView("2026-11-01", { ...big, packs: [{ id: "<script>", installs: 9 }, { id: 5, installs: 9 }] });
    expect(JSON.stringify(d.starter_kits)).not.toContain("script");
    expect(d.starter_kits).toEqual([]);
  });
  it("ignores a starter_kits key in the stored day: only the one computed from packs is returned", () => {
    const d = usageDayView("2026-11-01", { ...big, starter_kits: [{ id: "forged", installs: 99 }], starter_kits_installed: 99 });
    expect(JSON.stringify(d)).not.toContain("forged");
    expect(d.starter_kits_installed).toBe(6);
  });
});
