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

describe("orderForSwitcher", () => {
  it("lists unlabelled Workspaces first, then each Organisation together", () => {
    const out = orderForSwitcher([{ id: "1", organisation: "Beta" }, { id: "2" }, { id: "3", organisation: "Acme" }, { id: "4", organisation: "Beta" }]);
    expect(out.map((w) => w.id)).toEqual(["2", "1", "4", "3"]);
  });
});
