// The "Connect your GitHub repository" operations (spec 0144; GLOSSARY: Starter Kit, Workspace, Feed Key) against the
// local database: the Workspace per repository, only ticked Metrics, the Workspace Limit and who may do it.
import { afterEach, beforeAll, afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { createWorkspace } from "./page-data";
import { connectRepository, githubConnectState, githubLinks, onlyMade, parseRepository, prepareGithub, setUpGithubNumbers, GITHUB_PRESELECTED, githubAddLink, githubUseBranch, githubNotice } from "./github-connect";
import { workspace } from "./test/db-fixtures";
import { actorForSecret } from "./access-keys";
import { revokeFeedKey, submitFeedObservations } from "./feeds";
import { actorForGithubPass, githubPass, GithubPassLimited, githubWorkflowPath } from "./github-connect-token";
import { resetGithubKeysCache } from "./showcase-oidc-keys";
import { claims, fakeJwks, makeKey, sign } from "./test/oidc-fixtures";

let site: string | undefined;
beforeAll(() => { site = process.env.ZIFFR_SITE_URL; process.env.ZIFFR_SITE_URL = "https://ziffr.example.test"; });
afterAll(() => { if (site === undefined) delete process.env.ZIFFR_SITE_URL; else process.env.ZIFFR_SITE_URL = site; });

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
    expect(githubLinks("acme/webshop", "https://ziffr.example.test", `x/github/${"a".repeat(32)}`).addOnMaster).toContain("/acme/webshop/new/master?");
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
  it("makes everything at once: the ten numbers, a Feed, dashboards and no secret in the file; a later pick adds", async () => {
    const { actor } = await owner();
    const name = repo();
    await connectRepository(actor, name, true);
    const { data: metrics } = await db().from("metrics").select("id").eq("workspace_id", actor.workspaceId);
    expect(metrics).toHaveLength(GITHUB_PRESELECTED.length);
    const state = await githubConnectState(actor);
    expect(state).toMatchObject({ repository: name, stopped: false, ran: false, arrived: false, tiles: [] });
    expect((await db().from("dashboards").select("id").eq("workspace_id", actor.workspaceId)).data!.length).toBeGreaterThan(0);
    // Every weekly number made here follows the Kit's Workflow, and no other does.
    const followed = (await db().from("metrics").select("period, workflow_id").eq("workspace_id", actor.workspaceId)).data!;
    expect(followed.filter((x) => (x.period === "week") !== (x.workflow_id !== null))).toEqual([]);
    const at = new URL(state.links!.add);
    const link = `${at.origin}${at.pathname}\n${at.searchParams.get("value")}`;
    expect(link).toContain(`https://github.com/${name}/new/main\n`);
    const path = at.searchParams.get("filename")!;
    expect(path).toMatch(/^\.github\/workflows\/ziffr-github-feed-[0-9a-f]{12}\.yml$/);
    expect(link).toContain(`paths: ["${path}"]`);
    // The same every time for this connection.
    expect(new URL((await githubConnectState(actor)).links!.add).searchParams.get("filename")).toBe(path);
    expect(link).toContain("id-token: write");
    expect(link).toContain("env -u ACTIONS_ID_TOKEN_REQUEST_TOKEN -u ACTIONS_ID_TOKEN_REQUEST_URL npx");
    expect(link).not.toMatch(/secrets\.ZIFFR|zfk_/);
    await setUpGithubNumbers(actor, ["watchers", "views", "nonsense"]);
    expect((await githubConnectState(actor)).groups.flatMap((g) => g.numbers).filter((n) => n.made)).toHaveLength(11);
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

describe("a repository signing in with GitHub's token", () => {
  const signing = makeKey("k1");
  const stranger = makeKey("k1");
  const now = Date.now();
  const deps = () => { resetGithubKeysCache(); return { fetch: fakeJwks([signing]).fetchImpl, now: () => now }; };

  async function connected() {
    const { actor } = await owner();
    const name = repo();
    await connectRepository(actor, name, true);
    const { data } = await db().from("github_connections").select("audience, key_id").eq("workspace_id", actor.workspaceId).single();
    const good = (over: Record<string, unknown> = {}) => {
      const all = claims(now, { aud: data!.audience, repository: name, ...over }) as Record<string, unknown>;
      return { ...all, job_workflow_ref: over.job_workflow_ref ?? `${all.repository}/${githubWorkflowPath(data!.audience)}@${all.ref}` };
    };
    return { actor, name, keyId: String(data!.key_id), audience: data!.audience as string, good };
  }

  it("gets a pass that acts as that connection's Feed only", async () => {
    const c = await connected();
    const got = await githubPass(sign(signing, c.good({ repository: c.name.toUpperCase() })), deps());
    expect(got!.expiresIn).toBe(1800);
    const actor = await actorForSecret(got!.pass);
    expect(actor).toMatchObject({ feed: true, workspaceId: c.actor.workspaceId, key: { id: c.keyId } });
    expect((await githubConnectState(c.actor)).ran).toBe(true);
    // Another Workspace with the same repository name has another audience and gets nothing from this token.
    const other = await owner();
    await connectRepository(other.actor, c.name, true);
    expect((await actorForSecret(got!.pass))!.workspaceId).not.toBe(other.actor.workspaceId);
    // Its file has another name, so the one repository can hold both.
    const names = await Promise.all([c.actor, other.actor].map(async (a) => new URL((await githubConnectState(a)).links!.add).searchParams.get("filename")));
    expect(names[0]).not.toBe(names[1]);
    expect((await githubConnectState(other.actor)).ran).toBe(false);
    // Half an hour later it is over.
    expect(await actorForGithubPass(got!.pass, now + 31 * 60_000)).toBeNull();
    expect(await actorForGithubPass("zgh_" + "a".repeat(43))).toBeNull();
  });

  it("tells only Owners and Admins that numbers are on their way, until a value arrives or sending stops", async () => {
    const c = await connected();
    expect(await githubNotice(c.actor)).toEqual({ repository: c.name, stage: "waiting" });
    expect(await githubNotice({ ...c.actor, role: "member" })).toBeNull();
    expect(await githubNotice({ ...c.actor, role: "guest" })).toBeNull();
    const got = await githubPass(sign(signing, c.good()), deps());
    expect(await githubNotice(c.actor)).toEqual({ repository: c.name, stage: "sending" });
    expect(await githubNotice(c.actor, Date.now() + 31 * 60_000)).toEqual({ repository: c.name, stage: "late" });
    // Another Workspace hears nothing of this one.
    expect(await githubNotice((await owner()).actor)).toBeNull();
    const { data: one } = await db().from("metrics").select("slug").eq("workspace_id", c.actor.workspaceId).limit(1).single();
    const feed = await actorForSecret(got!.pass);
    const [sent] = await submitFeedObservations(feed as Parameters<typeof submitFeedObservations>[0], [{ metric: one!.slug as string, value: 3 }]);
    expect(sent.status).toBe("recorded");
    expect(await githubNotice(c.actor)).toBeNull();
  });

  it("says nothing of numbers once the key is revoked", async () => {
    const c = await connected();
    await revokeFeedKey(c.actor, Number(c.keyId));
    expect(await githubNotice(c.actor)).toBeNull();
  });

  it("is refused for a wrong audience, repository, issuer, time, signature, algorithm or repository id", async () => {
    const c = await connected();
    const bad = [
      sign(signing, c.good({ aud: "https://ziffr.example.test/github/other" })),
      sign(signing, c.good({ aud: undefined })),
      sign(signing, c.good({ repository: "evil/shop" })),
      sign(signing, c.good({ iss: "https://evil.example.test" })),
      sign(signing, c.good({ exp: Math.floor(now / 1000) - 600 })),
      sign(stranger, c.good()),
      sign(signing, c.good(), { alg: "none" }),
      "not-a-token",
      "x".repeat(100_000),
      7,
    ];
    for (const token of bad) expect(await githubPass(token, deps())).toBeNull();
    expect((await db().from("github_passes").select("jti").eq("workspace_id", c.actor.workspaceId)).data).toEqual([]);
    // The first accepted token fixes the repository id: a new repository under the old name is refused.
    expect(await githubPass(sign(signing, c.good()), deps())).not.toBeNull();
    expect(await githubPass(sign(signing, c.good({ repository_id: "999" })), deps())).toBeNull();
  });

  it("takes one token once, and nothing after the key is revoked", async () => {
    const c = await connected();
    const token = sign(signing, c.good());
    const first = await githubPass(token, deps());
    expect(await githubPass(token, deps())).toBeNull();
    await revokeFeedKey(c.actor, Number(c.keyId));
    expect(await actorForSecret(first!.pass)).toBeNull();
    expect(await githubPass(sign(signing, c.good()), deps())).toBeNull();
    expect((await githubConnectState(c.actor))).toMatchObject({ stopped: true, links: null });
    // Neither connecting again nor finishing the set-up replaces a revoked key; only allowing it again does.
    await connectRepository(c.actor, c.name);
    await prepareGithub(c.actor);
    expect((await githubConnectState(c.actor)).stopped).toBe(true);
    await githubUseBranch(c.actor, "master");
    await prepareGithub(c.actor, { allowAgain: true });
    expect((await db().from("github_connections").select("branch").eq("workspace_id", c.actor.workspaceId).single()).data!.branch).toBe("main");
    expect((await githubConnectState(c.actor)).stopped).toBe(false);
  });

  it("refuses a proof that lives too long, an overlong id and an audience of another shape", async () => {
    const c = await connected();
    const soon = Math.floor(Date.now() / 1000) + 26 * 60;
    for (const bad of [{ exp: soon }, { jti: "j".repeat(129) }, { jti: "a\u0000b" }, { aud: "https://ziffr.example.test/github/\u0000" }]) {
      expect(await githubPass(sign(signing, c.good(bad)), deps())).toBeNull();
    }
  });

  it("stops looking at an address after too many refused tries, and counts no accepted one", async () => {
    const c = await connected();
    const address = `192.0.2.${randomUUID()}`;
    expect(await githubPass(sign(signing, c.good()), { ...deps(), address })).not.toBeNull();
    for (let i = 0; i < 20; i++) expect(await githubPass("not-a-token", { ...deps(), address })).toBeNull();
    await expect(githubPass(sign(signing, c.good()), { ...deps(), address })).rejects.toThrow(GithubPassLimited);
    expect(await githubPass(sign(signing, c.good()), { ...deps(), address: `192.0.2.${randomUUID()}` })).not.toBeNull();
  });

  it("is refused for another workflow file, repository's workflow, event or branch", async () => {
    const c = await connected();
    const own = githubWorkflowPath(c.audience).split("/").pop()!;
    const file = (path: string, ref = "refs/heads/main", of = c.name) => `${of}/.github/workflows/${path}@${ref}`;
    const bad = [
      c.good({ job_workflow_ref: file("other.yml") }),
      // The one shared name of old connections, and the file of another connection, are not this connection's.
      c.good({ job_workflow_ref: file("ziffr-github-feed.yml") }),
      c.good({ job_workflow_ref: file("ziffr-github-feed-000000000000.yml") }),
      c.good({ job_workflow_ref: file(own, "refs/heads/main", "evil/lib") }),
      c.good({ job_workflow_ref: file(own, "refs/heads/dev") }),
      c.good({ event_name: "pull_request" }),
      c.good({ event_name: "pull_request_target" }),
      c.good({ ref: "refs/heads/dev" }),
      c.good({ ref: "refs/pull/1/merge", job_workflow_ref: file(own) }),
      c.good({ event_name: "release" }),
    ];
    for (const payload of bad) expect(await githubPass(sign(signing, payload), deps())).toBeNull();
    for (const event_name of ["release", "pull_request"]) {
      const tag = c.good({ event_name, ref: "refs/tags/v1", ref_type: "tag" });
      expect(await githubPass(sign(signing, tag), deps())).toBeNull();
    }
    for (const event_name of ["schedule", "workflow_dispatch", "push"]) expect(await githubPass(sign(signing, c.good({ event_name })), deps())).not.toBeNull();
    // master only once a person said so, and then no longer main.
    expect(await githubPass(sign(signing, c.good({ ref: "refs/heads/master" })), deps())).toBeNull();
    await githubUseBranch(c.actor, "master");
    expect(await githubPass(sign(signing, c.good()), deps())).toBeNull();
    expect(await githubPass(sign(signing, c.good({ ref: "refs/heads/master" })), deps())).not.toBeNull();
    await expect(githubUseBranch(c.actor, "dev")).rejects.toThrow(/main or master/);
  });

  it("keeps a connection made with the shared file name sending, under that name and its own", async () => {
    const c = await connected();
    await db().from("github_connections").update({ shared_file: true }).eq("workspace_id", c.actor.workspaceId).throwOnError();
    const file = (path: string) => `${c.name}/.github/workflows/${path}@refs/heads/main`;
    expect(await githubPass(sign(signing, c.good({ job_workflow_ref: file("ziffr-github-feed.yml") })), deps())).not.toBeNull();
    expect(await githubPass(sign(signing, c.good()), deps())).not.toBeNull();
    expect(await githubPass(sign(signing, c.good({ job_workflow_ref: file("other.yml") })), deps())).toBeNull();
  });

  it("is refused to a blocked person and in a closed Workspace", async () => {
    const c = await connected();
    expect(await githubAddLink(c.actor.personId, c.actor.workspaceId)).toContain("/new/main?");
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", c.actor.workspaceId);
    expect(await githubAddLink(c.actor.personId, c.actor.workspaceId)).toBeNull();
    await expect(connectRepository(c.actor, c.name)).rejects.toThrow(/cannot use/);
    await db().from("workspaces").update({ closed_by_admin_at: null }).eq("id", c.actor.workspaceId);
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", c.actor.workspaceId).single();
    await db().from("organisation_blocks").insert({ organisation_id: ws!.organisation_id, person_id: c.actor.personId, blocked_by: c.actor.personId }).throwOnError();
    expect(await githubAddLink(c.actor.personId, c.actor.workspaceId)).toBeNull();
    await expect(connectRepository(c.actor, c.name)).rejects.toThrow(/cannot use/);
    await db().from("organisation_blocks").delete().eq("person_id", c.actor.personId);
  });
});
