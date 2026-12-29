// The "Connect your GitHub repository" operations (spec 0144; GLOSSARY: Starter Kit, Workspace, Feed Key) against the
// local database: the Workspace per repository, only ticked Metrics, the Workspace Limit and who may do it.
import { afterEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { createWorkspace } from "./page-data";
import { connectRepository, createGithubKey, githubConnectState, githubLinks, onlyMade, parseRepository, setUpGithubNumbers, visitorNotice, GITHUB_PRESELECTED } from "./github-connect";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function owner() {
  const w = await workspace(); cleanups.push(w.cleanup);
  return { w, actor: w.actor(await w.person("owner")) };
}
const repo = () => `acme/shop-${Math.random().toString(36).slice(2, 8)}`;

describe("parseRepository", () => {
  it("takes owner/name and a github.com address, and nothing else", () => {
    expect(parseRepository(" https://github.com/acme/webshop.git/ ")).toBe("acme/webshop");
    for (const bad of ["acme", "acme/web shop", "acme/x/y", "acme/..", "a'b/c", "acme/x?y=1", 7]) expect(parseRepository(bad)).toBeNull();
    expect(githubLinks("acme/webshop", null).token).toContain("target_name=acme&expires_in=365&administration=read");
  });
});

describe("visitorNotice", () => {
  const now = Date.now();
  const day = 86_400_000;
  it("says add when visitor numbers never arrived, renew when they stopped, else nothing", () => {
    expect(visitorNotice([{ key: "stars", created: now, latest: now }], now)).toBeNull();
    expect(visitorNotice([{ key: "stars", created: now, latest: now }, { key: "views", created: now, latest: null }], now)).toBe("add");
    expect(visitorNotice([{ key: "views", created: now, latest: null }], now)).toBeNull();
    expect(visitorNotice([{ key: "views", created: now, latest: now - 6 * day }], now)).toBe("renew");
    expect(visitorNotice([{ key: "views", created: now, latest: now - day }], now)).toBeNull();
  });
});

describe("onlyMade", () => {
  it("drops the Slots and widgets of numbers not made", () => {
    const widget = (metricSlots: number[]) => ({ view: "line", metricSlots, settings: {}, title: null, x: 0, y: 0, w: 4, h: 4 }) as never;
    const t = { slots: [{ label: "a", multiple: false, suggests: "a" }, { label: "b", multiple: false, suggests: "b" }], body: { widgets: [widget([0]), widget([1])] } };
    const cut = onlyMade(t, new Map([["b", 5]]))!;
    expect(cut.fills).toEqual([[5]]);
    expect(cut.body.widgets.map((w) => w.metricSlots)).toEqual([[0]]);
    expect(onlyMade(t, new Map())).toBeNull();
  });
});

describe("setting up a repository", () => {
  it("makes only the ticked numbers, with a Feed, dashboards and a key; a later pick adds to them", async () => {
    const { actor } = await owner();
    const name = repo();
    await connectRepository(actor, name, true);
    await setUpGithubNumbers(actor, [...GITHUB_PRESELECTED, "nonsense"]);
    const { data: metrics } = await db().from("metrics").select("id").eq("workspace_id", actor.workspaceId);
    expect(metrics).toHaveLength(GITHUB_PRESELECTED.length);
    const state = await githubConnectState(actor);
    expect(state.repository).toBe(name);
    expect(state.groups.flatMap((g) => g.numbers).filter((n) => n.made)).toHaveLength(10);
    expect(state.connected).toMatchObject({ visitors: false, arrived: false, notice: null });
    expect((await db().from("dashboards").select("id").eq("workspace_id", actor.workspaceId)).data!.length).toBeGreaterThan(0);
    // Every weekly number made here follows the Kit's Workflow, and no other does.
    const followed = (await db().from("metrics").select("period, workflow_id").eq("workspace_id", actor.workspaceId)).data!;
    expect(followed.filter((x) => (x.period === "week") !== (x.workflow_id !== null))).toEqual([]);
    expect((await createGithubKey(actor)).length).toBeGreaterThan(20);
    await setUpGithubNumbers(actor, ["views"]);
    expect((await githubConnectState(actor)).connected?.visitors).toBe(true);
  });

  it("hands no key to an Admin who may not change the Feed's Metrics", async () => {
    const { w, actor } = await owner();
    await connectRepository(actor, repo(), true);
    await setUpGithubNumbers(actor, ["stars"]);
    const admin = w.actor(await w.person("admin"), "admin");
    await expect(createGithubKey(admin)).rejects.toThrow(/may not change/);
  });

  it("is refused to a member, and the same repository finds its Workspace again", async () => {
    const { w, actor } = await owner();
    const member = w.actor(await w.person("member"), "member");
    await expect(connectRepository(member, repo(), true)).rejects.toThrow();
    await expect(githubConnectState(member)).rejects.toThrow();
    const name = repo();
    const ws = await connectRepository(actor, name, true);
    expect(await connectRepository(actor, name.toUpperCase())).toBe(ws);
    await expect(connectRepository(actor, repo(), true)).rejects.toThrow(/another repository/);
  });

  it("is refused to a made-up person, and no Workspace is left when its Owner cannot be joined", async () => {
    const practice = await workspace("Practice", { practice: true }); cleanups.push(practice.cleanup);
    const madeUp = practice.actor(await practice.madeUp("member"), "owner");
    await expect(connectRepository(madeUp, repo())).rejects.toThrow(/made-up person/);
    const title = `Ownerless ${randomUUID()}`;
    await expect(createWorkspace(randomUUID(), title)).rejects.toThrow();
    expect((await db().from("workspaces").select("id").eq("name", title)).data).toEqual([]);
  });
});
