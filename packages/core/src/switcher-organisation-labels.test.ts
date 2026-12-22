import { describe, expect, it } from "vitest";
import { orderForSwitcher, switcherOrganisationLabels } from "./switcher-organisation-labels";

const implicit = { id: "i", name: "Installation", implicit: true };
const acme = { id: "a", name: "Acme", implicit: false };
const beta = { id: "b", name: "Beta", implicit: false };

describe("switcherOrganisationLabels", () => {
  it("never labels the implicit Organisation", () => {
    const m = switcherOrganisationLabels([{ id: "w1", organisation: implicit }, { id: "w2", organisation: acme }]);
    expect(m?.get("w2")).toBe("Acme");
    expect(m?.has("w1")).toBe(false);
    expect([...(m?.values() ?? [])]).not.toContain("Installation");
  });
  it("labels nothing for one Organisation", () => {
    expect(switcherOrganisationLabels([{ id: "w1", organisation: acme }, { id: "w2", organisation: acme }])).toBeNull();
  });
  it("labels real Organisations when there are two", () => {
    const m = switcherOrganisationLabels([{ id: "w1", organisation: acme }, { id: "w2", organisation: beta }]);
    expect(m?.get("w1")).toBe("Acme");
    expect(m?.get("w2")).toBe("Beta");
  });
});

describe("a Practice Workspace", () => {
  const personal = { id: "p", name: "Ann's Organisation", implicit: false };
  it("never makes a second Organisation: its personal Organisation shows no heading", () => {
    expect(switcherOrganisationLabels([{ id: "w1", organisation: acme }, { id: "p1", organisation: personal, practice: true }])).toBeNull();
  });
  it("is left out of the headings of two real Organisations", () => {
    const m = switcherOrganisationLabels([{ id: "w1", organisation: acme }, { id: "w2", organisation: beta }, { id: "p1", organisation: personal, practice: true }]);
    expect(m?.get("w1")).toBe("Acme");
    expect(m?.has("p1")).toBe(false);
  });
  it("is listed last, after every Organisation", () => {
    const out = orderForSwitcher([{ id: "p", practice: true }, { id: "1", organisation: "Beta" }, { id: "2" }, { id: "3", organisation: "Acme" }]);
    expect(out.map((w) => w.id)).toEqual(["2", "1", "3", "p"]);
  });
});

describe("orderForSwitcher", () => {
  it("lists unlabelled Workspaces first, then each Organisation together", () => {
    const out = orderForSwitcher([{ id: "1", organisation: "Beta" }, { id: "2" }, { id: "3", organisation: "Acme" }, { id: "4", organisation: "Beta" }]);
    expect(out.map((w) => w.id)).toEqual(["2", "1", "4", "3"]);
  });
});
