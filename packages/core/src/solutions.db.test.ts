// Installing and removing a Starter Kit that sets up several Workspaces (GLOSSARY: Kit Solution, Kit Workspace, Offer):
// all or nothing, only for Owners and Admins, a person in a role joins that one Workspace, and removal takes it all.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { proposedSolutionShares } from "./solution-shares";
import { healStaleSolutions, installSolution, listSolutions, previewSolution, removeSolution } from "./solutions";
import { workspace } from "./test/db-fixtures";

// Lets a test do something between two steps of a running install.
const hook = vi.hoisted(() => ({ afterWorkspace: undefined as (() => Promise<void>) | undefined }));
vi.mock("./page-data", async (original) => {
  const real = await original<typeof import("./page-data")>();
  return { ...real, createWorkspace: async (...args: Parameters<typeof real.createWorkspace>) => {
    const id = await real.createWorkspace(...args);
    await hook.afterWorkspace?.();
    return id;
  } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { hook.afterWorkspace = undefined; for (const c of cleanups.splice(0)) await c(); });
beforeAll(async () => { await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }).throwOnError(); });
afterAll(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });

const entry = (key: string, name: string) => ({ key, metric: { format: "ziffr.metric/1", name, period: "month", aggregation: "sum", polarity: "higher" } });
const kit = (more: Record<string, unknown> = {}) => JSON.stringify({
  format: "ziffr.pack/8", id: "acme/revenue", name: "Revenue kit", version: "1.0.0", summary: "Numbers for a revenue team.", author: { name: "Acme" }, license: "Ziffr-Pack-1.0", ziffr: ">=0.53",
  price: "on_request", partner_links: [{ title: "The course", description: "Twelve lessons.", url: "https://learn.acme.io/course?x=1" }],
  contents: {},
  workspaces: [
    { key: "leads", name: "Leads", contents: { metrics: [entry("leads", "Leads")] }, positions: [{ key: "cmo", name: "CMO", people: "one" }] },
    { key: "sales", name: "Sales", contents: { metrics: [entry("deals", "Deals")] } },
  ],
  offers: [{ from: "leads", metric: "leads", to: "sales" }],
  ...more,
});

async function setUp() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const cmo = await w.person("member");
  cleanups.unshift(async () => {
    const made = await db().from("solution_workspaces").select("workspace_id, solution_installs!inner(workspace_id)").eq("solution_installs.workspace_id", w.id);
    for (const m of made.data ?? []) await db().from("workspaces").delete().eq("id", m.workspace_id);
    await db().from("solution_installs").delete().eq("workspace_id", w.id);
  });
  return { w, owner, cmo };
}
const rolesIn = async (ws: string) => (await db().from("memberships").select("user_id, role").eq("workspace_id", ws)).data ?? [];
const yes = { unsigned: true, assistantTexts: true };

describe("a Starter Kit that sets up several Workspaces", () => {
  it("says what it would make, without a Partner Link's address", async () => {
    const { w, owner } = await setUp();
    const p = await previewSolution(w.actor(owner), kit());
    expect(p.workspaces.map((x) => x.name)).toEqual(["Leads", "Sales"]);
    expect(p.price).toBe("Price on request");
    expect(p.links).toEqual([{ title: "The course", description: "Twelve lessons.", host: "learn.acme.io", after: null }]);
    expect(JSON.stringify(p)).not.toContain("/course");
  });

  it("is for Owners and Admins only, and takes only Members of this Workspace", async () => {
    const { w, owner, cmo } = await setUp();
    await expect(previewSolution(w.actor(cmo, "member"), kit())).rejects.toThrow();
    await expect(installSolution(w.actor(cmo, "member"), kit(), yes)).rejects.toThrow();
    await expect(installSolution(w.actor(owner), kit(), { ...yes, people: { leads: [{ position: "cmo", people: ["t-someone-else"] }] } })).rejects.toThrow(/Members/);
    expect(await listSolutions(w.actor(owner))).toEqual([]);
  });

  it("makes the Workspaces, puts each person only where their role is, shares the numbers, and removes it all", async () => {
    const { w, owner, cmo } = await setUp();
    const made = await installSolution(w.actor(owner), kit(), { ...yes, people: { leads: [{ position: "cmo", people: [cmo] }] } });
    const [leads, sales] = made.workspaces;
    expect((await rolesIn(leads!.id)).map((m) => [m.user_id, m.role]).sort()).toEqual([[cmo, "member"], [owner, "owner"]].sort());
    expect((await rolesIn(sales!.id)).map((m) => m.user_id)).toEqual([owner]);
    const offers = await db().from("offers").select("source_workspace_id, target_workspace_id").eq("source_workspace_id", leads!.id);
    expect(offers.data).toEqual([{ source_workspace_id: leads!.id, target_workspace_id: sales!.id }]);
    await expect(installSolution(w.actor(owner), kit(), yes)).rejects.toThrow(/installed already/);
    const listed = await listSolutions(w.actor(owner));
    expect(listed[0]!.workspaces.map((x) => x.name).sort()).toEqual(["Leads", "Sales"]);
    await expect(removeSolution(w.actor(owner), made.solutionId, { [leads!.id]: "Leads" })).rejects.toThrow(/Type the name of Sales/);
    await removeSolution(w.actor(owner), made.solutionId, { [leads!.id]: "Leads", [sales!.id]: "Sales" }, async () => ({ messageId: "x" }));
    expect((await db().from("workspaces").select("id").in("id", [leads!.id, sales!.id])).data).toEqual([]);
    expect(await listSolutions(w.actor(owner))).toEqual([]);
  });

  it("leaves nothing behind when a step fails", async () => {
    const { w, owner } = await setUp();
    const before = (await db().from("workspaces").select("id", { count: "exact", head: true }).in("name", ["Leads", "Broken"])).count;
    // The second part's Derived Metric reads an entry that is not there for it to read, which only its set-up finds out.
    const bad = JSON.parse(kit()) as { workspaces: { contents: { metrics: unknown[] } }[]; offers: unknown[] };
    bad.workspaces[1]!.contents.metrics = [entry("deals", "Same name"), entry("other", "Same name")];
    await expect(installSolution(w.actor(owner), JSON.stringify(bad), yes)).rejects.toThrow();
    expect((await db().from("workspaces").select("id", { count: "exact", head: true }).in("name", ["Leads", "Broken"])).count).toBe(before);
    expect(await listSolutions(w.actor(owner))).toEqual([]);
    expect((await db().from("solution_installs").select("id").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("removes a half-install that stopped, but not one that is still running", async () => {
    const { w, owner } = await setUp();
    const made = await installSolution(w.actor(owner), kit(), yes);
    const ids = made.workspaces.map((x) => x.id);
    // As if the server had stopped before the last step.
    await db().from("solution_installs").update({ state: "installing" }).eq("id", made.solutionId).throwOnError();
    const here = { workspaceId: w.id, packId: "acme/revenue" };
    expect(await healStaleSolutions(here)).toBe(0);
    await expect(installSolution(w.actor(owner), kit(), yes)).rejects.toThrow(/being installed/);
    await db().from("solution_installs").update({ installed_at: new Date(Date.now() - 3_600_000).toISOString() }).eq("id", made.solutionId).throwOnError();
    const again = await installSolution(w.actor(owner), kit(), yes);
    expect((await db().from("workspaces").select("id").in("id", ids)).data).toEqual([]);
    expect((await listSolutions(w.actor(owner))).map((s) => s.id)).toEqual([again.solutionId]);
  });

  it("cannot finish an install whose half was claimed for removal, and never removes a finished one", async () => {
    const { w, owner } = await setUp();
    const here = { workspaceId: w.id, packId: "acme/revenue" };
    const later = () => new Date(Date.now() + 3_600_000);
    // The remover takes the record after 1 Workspace, and after all of them.
    for (const after of [1, 2]) {
      let seen = 0;
      hook.afterWorkspace = async () => { if (++seen === after) expect(await healStaleSolutions(here, later())).toBe(1); };
      await expect(installSolution(w.actor(owner), kit(), yes)).rejects.toThrow(/Nothing was added/);
      expect(seen).toBeGreaterThanOrEqual(after);
      expect((await db().from("solution_installs").select("id").eq("workspace_id", w.id)).data).toEqual([]);
      expect((await db().from("memberships").select("workspace_id").eq("user_id", owner)).data).toEqual([{ workspace_id: w.id }]);
    }
    hook.afterWorkspace = undefined;
    const made = await installSolution(w.actor(owner), kit(), yes);
    expect(await healStaleSolutions(here, later())).toBe(0);
    expect((await db().from("workspaces").select("id").in("id", made.workspaces.map((x) => x.id))).data).toHaveLength(2);
    // A removal that stopped half way is taken again.
    await db().from("solution_installs").update({ state: "removing" }).eq("id", made.solutionId).throwOnError();
    expect(await healStaleSolutions(here, later())).toBe(1);
  });

  it("shares nothing that was not ticked, and only what was proposed", async () => {
    const { w, owner, cmo } = await setUp();
    const file = JSON.parse(kit()) as { workspaces: Record<string, unknown>[]; offers?: unknown };
    delete file.offers;
    file.workspaces = [{ key: "leads", name: "Leads", positions: [{ key: "cmo", name: "CMO", people: "one" }], contents: { metrics: [{ ...entry("leads", "Leads"), editors: ["cmo"] }, { ...entry("deals", "Deals"), viewers: ["cmo"] }] } }, { key: "sales", name: "Sales", contents: { metrics: [entry("calls", "Calls")] } }];
    const text = JSON.stringify(file);
    const preview = await previewSolution(w.actor(owner), text);
    const people = [{ position: "cmo", people: [cmo] }];
    const proposed = proposedSolutionShares(preview.workspaces[0]!, people, [], preview.installer);
    expect(proposed.map((s) => [s.item, s.role, s.showsMore, s.suggested]).sort()).toEqual([["Deals", "viewer", true, false], ["Leads", "editor", true, false]]);
    const made = await installSolution(w.actor(owner), text, { ...yes, people: { leads: people }, shares: { leads: [proposed.find((s) => s.item === "Deals")!.id] } });
    const shares = await db().from("shares").select("user_id, role").eq("workspace_id", made.workspaces[0]!.id);
    expect(shares.data).toEqual([{ user_id: cmo, role: "viewer" }]);
  });
});
