// The checks for what the Runner would refuse only while building: a made-up person's address in two Workspaces, an Alert by a
// person who cannot see the Metric, and a Derived Metric made from a Derived Metric (GLOSSARY: Showcase File, Derived Metric, Alert).
import { checkShowcase } from "./check.js";

const person = (id: string, email: string, role = "member") => ({ id, name: id.toUpperCase(), email, role });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (workspaces: any[]): any => ({ format: "ziffr.showcase/1", organisation: { name: "Tiny" }, workspaces });
const messages = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.message);

describe("one person in several Workspaces", () => {
  const ws = (slug: string, email: string) => ({ slug, name: slug, people: [person("owner1", `o.${slug}@x.invalid`, "owner"), person("ceo", email)], metrics: [{ id: "sales", name: "Sales" }] });
  it("is refused with a way out when the address is used twice", () => {
    const r = checkShowcase(file([ws("aa", "ceo@x.invalid"), ws("bb", "ceo@x.invalid"), ws("cc", "CEO@x.invalid")]));
    const m = r.mistakes.filter((x) => x.message.includes("one made-up person"));
    expect(m).toHaveLength(2);
    expect(m[0].message).toContain("also used in the Workspace “aa”");
    expect(m[0].fix).toContain("ceo.bb@x.invalid");
  });
  it("passes when each Workspace has its own address", () => {
    expect(checkShowcase(file([ws("aa", "ceo.aa@x.invalid"), ws("bb", "ceo.bb@x.invalid")])).mistakes).toEqual([]);
  });
});

describe("an Alert by a person who cannot see the Metric", () => {
  const base = (extra: object = {}, by = "a") => file([{
    slug: "ws", name: "W", people: [person("boss", "boss@x.invalid", "owner"), person("a", "a@x.invalid")], groups: [{ name: "Everyone", members: ["boss"] }, { name: "Team", members: ["a"] }],
    metrics: [{ id: "m", name: "M" }], shares: [{ metric: "m", group: "Everyone" }], alerts: [{ metric: "m", kind: "at_or_above", value: 1, by }], ...extra }]);
  it("is refused, naming the Alert, the person and the Metric", () => {
    const m = checkShowcase(base()).mistakes.find((x) => x.message.startsWith("Alert 1:"));
    expect(m?.message).toBe("Alert 1: a cannot see the Metric “m”, so cannot make an Alert on it.");
    expect(m?.path).toBe("workspaces[0].alerts[0].by");
  });
  it("passes for the owner, a person Share, or a Group Share", () => {
    expect(messages(base({}, "boss"))).toEqual([]);
    expect(messages(base({ shares: [{ metric: "m", person: "a" }] }))).toEqual([]);
    expect(messages(base({ shares: [{ metric: "m", group: "Team" }] }))).toEqual([]);
  });
  it("passes when the Alert names no `by` (the Metric's owner)", () => {
    expect(messages(base({ alerts: [{ metric: "m", kind: "at_or_above", value: 1 }] }))).toEqual([]);
  });
});

describe("a Derived Metric made from a Derived Metric", () => {
  const derived = (cFormula: string) => file([{ slug: "ws", name: "W", metrics: [{ id: "a", name: "A" }, { id: "b", name: "B", formula: "{a} * 2" }, { id: "c", name: "C", formula: cFormula }] }]);
  it("is refused, naming the inner one", () => {
    const m = checkShowcase(derived("{a} - {b}")).mistakes.find((x) => x.path.endsWith("metrics[2].formula"));
    expect(m?.message).toContain("uses {b}, which is a Derived Metric itself");
  });
  it("passes when it uses plain Metrics only", () => {
    expect(messages(derived("{a} - {a}"))).toEqual([]);
  });
});
