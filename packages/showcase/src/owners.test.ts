// Owners and Shares of a Showcase File (GLOSSARY: Showcase File, Share; spec 0098): what check refuses, and what the defaults say.
import { checkShowcase } from "./check.js";
import { defaultOwner, resolveShares } from "./owners.js";
import type { ShowcaseWorkspace } from "./format.js";

const people = [
  { id: "boss", name: "Boss", email: "boss@x.invalid", role: "owner" },
  { id: "ann", name: "Ann", email: "ann@x.invalid", role: "member" },
  { id: "gus", name: "Gus", email: "gus@x.invalid", role: "guest" },
];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (extra: Record<string, unknown> = {}): any => ({
  format: "ziffr.showcase/1", organisation: { name: "T" },
  workspaces: [{ slug: "tiny", name: "Tiny", people, groups: [{ name: "All", members: ["boss", "ann"] }], metrics: [{ id: "sales", name: "Sales" }, { id: "cost", name: "Cost", owner: "ann" }], dashboards: [{ name: "Main", widgets: [{ metric: "sales" }] }], ...extra }],
});
const messages = (v: unknown) => checkShowcase(v).mistakes.map((m) => `${m.path}: ${m.message}`);

describe("owners and Shares in check", () => {
  it("accepts owners and Shares that name what exists", () => {
    const f = file({ shares: [{ metric: "sales", person: "ann", role: "editor" }, { dashboard: "Main", group: "All" }] });
    f.workspaces[0].metrics[0].owner = "boss";
    expect(checkShowcase(f).mistakes).toEqual([]);
  });
  it("refuses an unknown person or Group, with a suggestion", () => {
    const f = file({ shares: [{ metric: "sales", person: "anne" }, { metric: "sales", group: "Al" }] });
    f.workspaces[0].metrics[1].owner = "nobody";
    const m = messages(f).join("\n");
    expect(m).toContain("workspaces[0].metrics[1].owner");
    expect(m).toContain("workspaces[0].shares[0].person");
    expect(m).toContain("workspaces[0].shares[1].group");
    expect(checkShowcase(f).mistakes.find((x) => x.path.endsWith("shares[0].person"))?.didYouMean).toBe("ann");
  });
  it("refuses a Share to the owner, also the default one, and a Guest as owner", () => {
    const f = file({ shares: [{ metric: "sales", person: "boss" }, { metric: "cost", person: "ann" }] });
    f.workspaces[0].metrics[1].owner = "gus";
    const m = messages(f).join("\n");
    expect(m).toContain("shares[0].person: “boss” owns this already");
    expect(m).toContain("metrics[1].owner: “gus” is a Guest");
  });
  it("refuses a Share that names two things, none, or twice", () => {
    const m = messages(file({ shares: [{ metric: "sales", dashboard: "Main", person: "ann" }, { person: "ann" }, { metric: "cost", person: "boss" }, { metric: "cost", person: "boss" }] })).join("\n");
    expect(m).toContain("more than one thing");
    expect(m).toContain("nothing to share");
    expect(m).toContain("twice");
  });
  it("refuses a second owner (a list) and a role that is not viewer or editor", () => {
    const f = file();
    f.workspaces[0].metrics[0].owners = ["boss", "ann"];
    f.workspaces[0].shares = [{ metric: "sales", person: "ann", role: "owner" }];
    const m = messages(f).join("\n");
    expect(m).toContain("metrics[0]");
    expect(m).toContain("shares[0].role");
  });
});

describe("the defaults", () => {
  const ws = (extra = {}) => file(extra).workspaces[0] as ShowcaseWorkspace;
  it("makes the first Owner or Admin the owner", () => {
    expect(defaultOwner(ws())).toBe("boss");
    expect(defaultOwner({ people: [people[1]!] } as ShowcaseWorkspace)).toBeUndefined();
  });
  it("shares everything as viewer with every other person when the file says nothing", () => {
    const shares = resolveShares(ws()).map((s) => `${s.of.kind}:${"id" in s.of ? s.of.id : s.of.index}>${s.with.id}:${s.role}`);
    expect(shares).toContain("metric:sales>ann:viewer");
    expect(shares).toContain("metric:sales>gus:viewer");
    expect(shares).not.toContain("metric:sales>boss:viewer");
    expect(shares).toContain("metric:cost>boss:viewer");
    expect(shares).not.toContain("metric:cost>ann:viewer");
    expect(shares).toContain("dashboard:0>boss:viewer");
  });
  it("shares nothing with `shares: []`, and only what is listed otherwise", () => {
    expect(resolveShares(ws({ shares: [] }))).toEqual([]);
    expect(resolveShares(ws({ shares: [{ dashboard: "Main", group: "All", role: "editor" }] }))).toEqual([{ of: { kind: "dashboard", index: 0 }, with: { kind: "group", id: "All" }, role: "editor" }]);
  });
});

describe("bounds", () => {
  it("refuses a file whose default sharing would write more Shares than the limit, and says how to cut it", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, email: `p${i}@x.invalid`, role: i === 0 ? "owner" : "member" }));
    const f = file({ people: many, metrics: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, name: `M${i}` })), dashboards: [], groups: [] });
    const m = checkShowcase(f).mistakes.find((x) => x.path === "workspaces[0]");
    expect(m?.message).toContain("Shares");
    expect(m?.fix).toContain("write `shares` yourself");
    f.workspaces[0].shares = [];
    expect(checkShowcase(f).mistakes).toEqual([]);
  });
  it("shortens a long name in a message, and does not walk a list past its limit when the schema failed", () => {
    const f = file();
    f.workspaces[0].people = [{ id: "boss", name: "B", email: "b@x.invalid", role: "owner" }];
    f.workspaces[0].metrics[0].owner = "x".repeat(500);
    const r = checkShowcase(f);
    expect(r.mistakes.every((x) => x.message.length < 600)).toBe(true);
    const g = file();
    g.workspaces[0].groups = Array.from({ length: 5000 }, (_, i) => ({ name: `g${i}`, members: ["nobody"] }));
    const t = checkShowcase(g).mistakes;
    // the schema's own "too many" plus at most the first 50 Groups' members, not 5000
    expect(t.filter((x) => x.path.includes(".members[")).length).toBeLessThanOrEqual(50);
  });
});
