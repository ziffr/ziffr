// Assistant Proposals against the database (spec 0134, ticket 2; GLOSSARY: Assistant Proposal): a wrong, used, expired or foreign id, a confirm
// by another key or person, two confirms at once, a changed fingerprint, rights lost before the confirm, the daily limit across two keys, and
// what a web role can reach. With a stub handler: the real kinds of change come with later tickets.
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { ASSISTANT_PROPOSALS_PER_DAY, MAX_ASSISTANT_PROPOSAL_ARGS, confirmAssistantProposal, proposeChange, type AssistantProposalHandler } from "./assistant-proposals";
import { expireAssistantProposals } from "./assistant-proposal-expiry";
import { db } from "./db";
import { reencryptionJob } from "./workspace-key-job";
import { forgetWorkspaceKey, installationKeyWrapper, sealedVersion } from "./workspace-keys";
import { auditRowsOf, workspace } from "./test/db-fixtures";

/** Lets one test make the sealing of an answer fail. */
const seals = vi.hoisted(() => ({ fail: false }));
vi.mock("./sealed-columns", async (original) => {
  const real = await original<typeof import("./sealed-columns")>();
  const sealRow: typeof real.sealRow = async (table, workspaceId, row) => {
    if (seals.fail && table === "assistant_proposals" && "result" in row) throw new Error("no key");
    return real.sealRow(table, workspaceId, row);
  };
  return { ...real, sealRow };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  seals.fail = false;
  vi.restoreAllMocks();
  for (const c of cleanups.splice(0)) await c();
});

type Args = { to: string; address: string };
const ARGS: Args = { to: "Ada", address: "ada@example.test" };

/** A stub handler: its facts and refusal can be changed between propose and confirm, and it counts its runs. */
function stub(over: { newWorkspace?: boolean } = {}) {
  const state = { facts: "as read" as unknown, refusal: null as string | null, fail: null as Error | null, runs: [] as Args[] };
  const handler: AssistantProposalHandler<Args, { sent: number }> = {
    kind: "setup_round",
    newWorkspace: over.newWorkspace,
    check: async (_a, args) => {
      if (state.refusal) throw new Refused(state.refusal);
      return { readBack: `Send to "${args.to}" (${args.address})?`, facts: { address: args.address, extra: state.facts } };
    },
    run: async (_a, args) => {
      state.runs.push(args);
      if (state.fail) throw state.fail;
      return { sent: state.runs.length };
    },
  };
  return { handler, state, handlers: { setup_round: handler as unknown as AssistantProposalHandler<never, unknown> } };
}

async function setup() {
  const w = await workspace("Assistant proposals"); cleanups.push(w.cleanup);
  const me = await w.person("member");
  const other = await w.person("member");
  const keyFor = async (person: string): Promise<KeyActor> => {
    const { secret } = await createAccessKey(w.actor(person, "member"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
    return (await actorForKey(secret))!;
  };
  return { w, me, other, key: await keyFor(me), keyFor };
}

/** As if the person had had time to hear it: a confirm in the first five seconds is refused. */
const age = async (person: string, seconds = 6) => {
  const { data } = await db().from("assistant_proposals").select("id, created_at, expires_at").eq("person_id", person).eq("state", "open");
  for (const r of data ?? []) {
    const back = (t: string) => new Date(Date.parse(t) - seconds * 1000).toISOString();
    await db().from("assistant_proposals").update({ created_at: back(r.created_at), expires_at: back(r.expires_at) }).eq("id", r.id);
  }
};
const rows = async (person: string) => (await db().from("assistant_proposals").select("*").eq("person_id", person).order("created_at")).data!;
const reasonOf = async (p: Promise<unknown>) => p.then(() => "ran", (e: { reason?: string }) => e.reason ?? String(e));

describe("an Assistant Proposal", () => {
  it("stores hashed id and sealed arguments, runs once after a yes, repeats the first answer and is audited", async () => {
    const { w, me, key } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    expect(p.readBack).toContain("ada@example.test");
    const [r] = await rows(me);
    expect(JSON.stringify(r)).not.toContain(p.id);
    expect(JSON.stringify(r)).not.toContain("ada@");
    expect(r.state).toBe("open");
    expect(s.state.runs).toHaveLength(0);
    await age(me);
    expect(await confirmAssistantProposal(key, p.id, s.handlers)).toEqual({ kind: "setup_round", state: "done", result: { sent: 1 }, repeated: false });
    expect(await confirmAssistantProposal(key, p.id, s.handlers)).toEqual({ kind: "setup_round", state: "done", result: { sent: 1 }, repeated: true });
    expect(s.state.runs).toEqual([ARGS]);
    const kinds = (await auditRowsOf(w.id, "assistant_proposal.")).map((a) => a.kind);
    expect(kinds).toContain("assistant_proposal.proposed");
    expect(kinds).toContain("assistant_proposal.confirmed");
  });

  it("seals the arguments of a change with no Workspace yet and opens them again", async () => {
    const { me, key } = await setup();
    const s = stub({ newWorkspace: true });
    const p = await proposeChange(key, s.handler, ARGS);
    const [r] = await rows(me);
    expect(r.workspace_id).toBeNull();
    if (process.env.ZIFFR_SECRETS_KEY) expect(r.args).not.toContain("ada@");
    await age(me);
    await confirmAssistantProposal(key, p.id, s.handlers);
    expect(s.state.runs).toEqual([ARGS]);
  });

  it("refuses a confirm in the first five seconds and takes it afterwards", async () => {
    const { me, key } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("too_soon");
    await age(me);
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("ran");
  });

  it("refuses a wrong, malformed, expired or replaced id", async () => {
    const { me, key } = await setup();
    const s = stub();
    for (const id of ["A".repeat(22), "short", "", null, 7, { id: 1 }]) expect(await reasonOf(confirmAssistantProposal(key, id, s.handlers))).toBe("unknown");
    const first = await proposeChange(key, s.handler, ARGS);
    const second = await proposeChange(key, s.handler, ARGS);
    expect((await rows(me)).map((r) => r.state)).toEqual(["expired", "open"]);
    await age(me);
    expect(await reasonOf(confirmAssistantProposal(key, first.id, s.handlers))).toBe("expired");
    await age(me, 601);
    expect(await reasonOf(confirmAssistantProposal(key, second.id, s.handlers))).toBe("expired");
    expect(s.state.runs).toHaveLength(0);
  });

  it("refuses another key, another person and a key of another Workspace, and stays open for its own", async () => {
    const { me, other, key, keyFor } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    const mine = await keyFor(me);
    const theirs = await keyFor(other);
    const elsewhere = await setup();
    for (const a of [mine, theirs, elsewhere.key]) expect(await reasonOf(confirmAssistantProposal(a, p.id, s.handlers))).toBe("unknown");
    // An actor that claims another person or Workspace than its key's is stopped before anything is looked up.
    await expect(confirmAssistantProposal({ ...key, personId: other }, p.id, s.handlers)).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmAssistantProposal({ ...key, workspaceId: elsewhere.w.id }, p.id, s.handlers)).rejects.toBeInstanceOf(Forbidden);
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("ran");
  });

  it("runs once when confirmed twice at once", async () => {
    const { me, key } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    const both = await Promise.allSettled([confirmAssistantProposal(key, p.id, s.handlers), confirmAssistantProposal(key, p.id, s.handlers)]);
    expect(s.state.runs).toHaveLength(1);
    for (const b of both) if (b.status === "rejected") expect(b.reason.reason).toBe("busy");
  });

  it("refuses a change whose read-back facts changed, and never runs it afterwards", async () => {
    const { me, key } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    s.state.facts = "someone joined the Group";
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("changed");
    s.state.facts = "as read";
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("failed");
    expect(s.state.runs).toHaveLength(0);
    expect((await rows(me))[0].state).toBe("failed");
  });

  it("checks rights again at the confirm: a refusing check, a revoked key, a person who left or became a Guest", async () => {
    const { w, me, key, keyFor } = await setup();
    const s = stub();
    let p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    s.state.refusal = "You no longer see that Metric.";
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toThrow("You no longer see that Metric.");
    // The same words again, not a second try.
    s.state.refusal = null;
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toThrow("You no longer see that Metric.");

    p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", w.id).eq("user_id", me);
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toBeInstanceOf(Forbidden);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", me);
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(key.key.id));
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toBeInstanceOf(Forbidden);
    await expect(proposeChange(key, s.handler, ARGS)).rejects.toBeInstanceOf(Forbidden);

    const second = await keyFor(me);
    p = await proposeChange(second, s.handler, ARGS);
    await age(me);
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", me);
    await expect(confirmAssistantProposal(second, p.id, s.handlers)).rejects.toBeInstanceOf(Forbidden);
    expect(s.state.runs).toHaveLength(0);
  });

  it("says it is not certain once the run was entered, the first time and again", async () => {
    const { me, key } = await setup();
    const s = stub();
    for (const [fail, words] of [[new Error("socket closed"), "It is not certain"], [new Refused("The second one was refused."), "The second one was refused. It is not certain"]] as const) {
      const p = await proposeChange(key, s.handler, ARGS);
      await age(me);
      s.state.fail = fail;
      for (let i = 0; i < 2; i++) {
        const e = await confirmAssistantProposal(key, p.id, s.handlers).then(() => null, (x: { reason: string; message: string }) => x);
        expect(e?.reason).toBe("unsure");
        expect(e?.message).toContain(words);
        expect(e?.message).not.toContain("could not be made");
      }
    }
    expect(s.state.runs).toHaveLength(2);
  });

  it("does not call a change failed when how it ended cannot be written, and the clean-up says it is not certain", async () => {
    const { me, key } = await setup();
    const s = stub();
    const p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    const client = db();
    const real = client.rpc.bind(client);
    const spy = vi.spyOn(client, "rpc").mockImplementation(((fn: string, args?: object) =>
      fn === "assistant_proposal_finish" ? Promise.resolve({ data: null, error: { message: "down" } }) : real(fn, args)) as never);
    expect(await confirmAssistantProposal(key, p.id, s.handlers)).toMatchObject({ state: "done", result: { sent: 1 } });
    expect(spy).toHaveBeenCalledWith("assistant_proposal_finish", expect.anything());
    spy.mockRestore();
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("busy");
    await db().from("assistant_proposals").update({ decided_at: new Date(Date.now() - 7_200_000).toISOString() }).eq("person_id", me);
    await expireAssistantProposals();
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toThrow("It is not certain whether this was done. Check before proposing it again.");
    expect(s.state.runs).toHaveLength(1);
  });

  it("survives a sealing error at the end: a done change stays done and a refusal keeps its words", async () => {
    const { me, key } = await setup();
    const s = stub();
    let p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    seals.fail = true;
    expect(await confirmAssistantProposal(key, p.id, s.handlers)).toMatchObject({ state: "done", result: { sent: 1 } });
    expect((await rows(me))[0].state).toBe("done");
    seals.fail = false;
    p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    s.state.refusal = "You no longer see that Metric.";
    seals.fail = true;
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toThrow("You no longer see that Metric.");
    expect((await rows(me))[1].state).toBe("failed");
  });

  it("records the confirm before the run, and a refused or unfinished one", async () => {
    const { w, me, key } = await setup();
    const s = stub();
    const kinds = async () => (await auditRowsOf(w.id, "assistant_proposal.")).map((a) => a.kind).filter((k) => k !== "assistant_proposal.proposed").sort();
    let during: string[] = [];
    const run = s.handler.run;
    s.handler.run = async (a, args) => {
      during = await kinds();
      return run(a, args);
    };
    let p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    s.state.fail = new Error("socket closed");
    expect(await reasonOf(confirmAssistantProposal(key, p.id, s.handlers))).toBe("unsure");
    expect(during).toEqual(["assistant_proposal.confirmed"]);
    expect(await kinds()).toEqual(["assistant_proposal.confirmed", "assistant_proposal.failed"]);
    p = await proposeChange(key, s.handler, ARGS);
    await age(me);
    s.state.refusal = "No.";
    await expect(confirmAssistantProposal(key, p.id, s.handlers)).rejects.toThrow("No.");
    expect((await kinds()).filter((k) => k === "assistant_proposal.failed")).toHaveLength(2);
  });

  it("answers the state of a held or stopped one to a repeated confirm", async () => {
    const { me, key } = await setup();
    const s = stub();
    for (const state of ["held", "stopped"]) {
      const p = await proposeChange(key, s.handler, ARGS);
      await age(me);
      await confirmAssistantProposal(key, p.id, s.handlers);
      await db().from("assistant_proposals").update({ state }).eq("person_id", me).eq("state", "done");
      expect(await confirmAssistantProposal(key, p.id, s.handlers)).toMatchObject({ state, repeated: true });
    }
  });

  it("ends the open one of a key that was attached to a connection later", async () => {
    const { me, key } = await setup();
    const s = stub();
    const first = await proposeChange(key, s.handler, ARGS);
    await db().from("access_keys").update({ connection_id: randomUUID() }).eq("id", Number(key.key.id));
    await proposeChange(key, s.handler, ARGS);
    expect((await rows(me)).map((r) => r.state)).toEqual(["expired", "open"]);
    await age(me);
    expect(await reasonOf(confirmAssistantProposal(key, first.id, s.handlers))).toBe("expired");
  });

  it("counts refused attempts towards the day's limit and checks it before the handler", async () => {
    const { me, key } = await setup();
    const s = stub();
    let checks = 0;
    const check = s.handler.check;
    s.handler.check = (a, args) => {
      checks++;
      return check(a, args);
    };
    s.state.refusal = "Not yours.";
    for (let i = 0; i < ASSISTANT_PROPOSALS_PER_DAY; i++) await expect(proposeChange(key, s.handler, ARGS)).rejects.toThrow("Not yours.");
    expect(await reasonOf(proposeChange(key, s.handler, ARGS))).toBe("limit");
    expect(checks).toBe(ASSISTANT_PROPOSALS_PER_DAY);
    expect((await rows(me)).every((r) => r.state === "checking")).toBe(true);
  }, 120_000);

  it("counts the day's proposals over all of a person's keys", async () => {
    const { me, key, keyFor } = await setup();
    const s = stub();
    const second = await keyFor(me);
    for (let i = 0; i < ASSISTANT_PROPOSALS_PER_DAY - 1; i++) await proposeChange(i % 2 ? key : second, s.handler, ARGS);
    const last = await Promise.allSettled([proposeChange(key, s.handler, ARGS), proposeChange(second, s.handler, ARGS)]);
    expect(last.map((l) => l.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await reasonOf(proposeChange(key, s.handler, ARGS))).toBe("limit");
    expect(await rows(me)).toHaveLength(ASSISTANT_PROPOSALS_PER_DAY);
  }, 120_000);

  it("is cleared by the job: ends the overdue, gives up on a stuck one, deletes after 30 days", async () => {
    const { me, key, keyFor } = await setup();
    const s = stub();
    await proposeChange(key, s.handler, ARGS);
    await age(me, 601);
    await proposeChange(await keyFor(me), s.handler, ARGS);
    await db().from("assistant_proposals").update({ state: "confirmed", decided_at: new Date(Date.now() - 7_200_000).toISOString() }).eq("person_id", me).eq("state", "open").gt("expires_at", new Date().toISOString());
    await expireAssistantProposals();
    expect((await rows(me)).map((r) => r.state).sort()).toEqual(["expired", "failed"]);
    await db().from("assistant_proposals").update({ created_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }).eq("person_id", me);
    await expireAssistantProposals();
    expect(await rows(me)).toHaveLength(0);
  });

  it("cannot be read, written or moved by a web role", async () => {
    const { key } = await setup();
    await proposeChange(key, stub().handler, ARGS);
    const status = process.env.SUPABASE_ANON_KEY ? null : (JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" })) as { ANON_KEY: string });
    const anon = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY ?? status!.ANON_KEY);
    const read = await anon.from("assistant_proposals").select("*");
    expect(read.data ?? []).toHaveLength(0);
    expect(read.error).not.toBeNull();
    expect((await anon.from("assistant_proposals").delete().neq("kind", "x")).error).not.toBeNull();
    expect((await anon.rpc("assistant_proposal_claim", { p_code_hash: "0".repeat(64), p_person: "p", p_key: 1, p_workspace: null })).error).not.toBeNull();
    expect((await anon.rpc("assistant_proposal_open", { p_id: randomUUID(), p_fingerprint: "x" })).error).not.toBeNull();
    expect((await anon.rpc("assistant_proposals_expire")).error).not.toBeNull();
  });

  it("moves the largest arguments and answer to a newer Workspace Key version", async () => {
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64");
    try {
      const { w, me, key } = await setup();
      cleanups.push(async () => forgetWorkspaceKey(w.id));
      // Three bytes a character: the most room a text of this length takes.
      const big: Args = { to: "€".repeat(MAX_ASSISTANT_PROPOSAL_ARGS - 100), address: ARGS.address };
      const s = stub();
      s.handler.run = async () => ({ sent: "€".repeat(39_000) }) as unknown as { sent: number };
      const done = await proposeChange(key, s.handler, big);
      await age(me);
      await confirmAssistantProposal(key, done.id, s.handlers);
      const open = await proposeChange(key, s.handler, big);
      for (const r of await rows(me)) expect(sealedVersion(r.args)).toBe(1);
      const { wrapped, under } = await installationKeyWrapper().wrap(w.id, 2, randomBytes(32));
      await db().from("workspace_keys").update({ retired_at: new Date().toISOString() }).eq("workspace_id", w.id).eq("version", 1);
      await db().from("workspace_keys").insert({ workspace_id: w.id, version: 2, wrapped, wrapper: "installation", wrapped_under: under });
      forgetWorkspaceKey(w.id);
      await reencryptionJob({ only: [w.id] });
      const after = await rows(me);
      expect(after.map((r) => sealedVersion(r.args))).toEqual([2, 2]);
      expect(sealedVersion(after[0].result)).toBe(2);
      expect(after[1].result).toBeNull();
      await age(me);
      expect(await reasonOf(confirmAssistantProposal(key, open.id, s.handlers))).toBe("ran");
    } finally {
      if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
      else process.env.ZIFFR_SECRETS_KEY = saved;
    }
  }, 120_000);
});
