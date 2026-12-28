// The side a unit is proposed on while it is typed (ticket #184): well-known signs and currency codes only.
import { describe, expect, it, vi } from "vitest";
import { suggestedSide } from "./units";

describe("suggestedSide", () => {
  it("puts dollar, pound and yen signs and currency codes before the number", () => {
    for (const u of ["$", " $ ", "US$", "£", "¥", "CHF", "USD"]) expect(suggestedSide(u)).toBe("before");
  });
  it("puts the euro, percent and Nordic krona after it", () => {
    for (const u of ["€", "%", "kr"]) expect(suggestedSide(u)).toBe("after");
  });
  it("proposes nothing for other units, so the chosen side stays", () => {
    for (const u of ["", "d", "pc", "km", "chf", "users"]) expect(suggestedSide(u)).toBeNull();
  });
});

// The tables are built when the module loads; loading it afresh inside the test is what lets a mutation run see them.
const fresh = async () => {
  vi.resetModules();
  return import("./units");
};

describe("the unit tables", () => {
  it("puts every sign on its own side", async () => {
    const { suggestedSide, UNIT_POSITIONS } = await fresh();
    for (const u of ["$", "US$", "A$", "C$", "NZ$", "HK$", "S$", "R$", "£", "¥", "₹", "₩", "₱", "₪", "฿", "₦"]) expect(suggestedSide(u), u).toBe("before");
    for (const u of ["€", "%", "kr", "zł", "Kč", "Ft", "₽", "₴", "lei"]) expect(suggestedSide(u), u).toBe("after");
    expect(UNIT_POSITIONS).toEqual(["before", "after"]);
  });
  it("takes only exactly three capitals for a currency code", async () => {
    const { suggestedSide } = await fresh();
    for (const u of ["EURO", "xCHF", "CHF/h"]) expect(suggestedSide(u), u).toBeNull();
  });
  it("starts a money Metric with the currency's unit", async () => {
    const { moneyUnit } = await fresh();
    for (const none of [null, undefined, "", "EUR"]) expect(moneyUnit(none)).toEqual({ unit: "€", unit_position: "after" });
    expect(moneyUnit("USD")).toEqual({ unit: "$", unit_position: "before" });
    expect(moneyUnit("CHF")).toEqual({ unit: "CHF ", unit_position: "before" });
  });
});
