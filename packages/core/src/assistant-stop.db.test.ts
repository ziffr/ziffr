// Stop and undo of Assistant Proposals against the database (spec 0134, section 8; GLOSSARY: Assistant Proposal): every way a
// confirm, the release job, an undo and "This was not me" can end. A stop never reads as done with while something of it is
// still there or waiting. With a stub handler, so that each exit is reached on purpose.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Refused, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { assistantActions, releaseHeldProposals, retryOwedDrops, thisWasNotMe, undoConfirmed } from "./assistant-held";
import { confirmAssistantProposal, proposeChange, type AssistantProposalHandler } from "./assistant-proposals";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const c of cleanups.splice(0)) await c();
});

type Knobs = {
  hold?: boolean;
  /** What `undo` does; "none" is a kind without one. */
  undo?: "ok" | "stays" | "throws" | "none";
  /** `drop` fails. */
  dropFails?: boolean;
  /** The person asks to stop it at this point of the confirm or the release. */
  stopIn?: "check" | "run";
  /** The check or the run is refused (at the confirm, or at the release). */
  fails?: "check" | "run";
  /** Writing how it ended fails: every time, or once. */
  finish?: "broken" | "once";
};

async function setup() {
  const w = await workspace("Assistant stops"); cleanups.push(w.cleanup);
  const me = await w.person("member");
  const { secret } = await createAccessKey(w.actor(me, "member"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
  const key: KeyActor = (await actorForKey(secret))!;
  return { w, me, key, person: w.actor(me, "member") };
}

const row = async (person: string) => (await db().from("assistant_proposals").select("*").eq("person_id", person).single()).data!;
const askStop = async (person: string) => { await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", person).eq("state", "confirmed"); };

/** A stub handler whose `made` and `waiting` say what is still there. */
function stub(person: string, knobs: Knobs) {
  const state = { made: false, waiting: true, releasing: false, proposed: false };
  const at = async (point: "check" | "run") => {
    // Proposing is not one of the exits. A held one is stopped in, and fails at, the release, not the confirm.
    if (!state.proposed) return;
    if (knobs.hold && !state.releasing) return;
    if (knobs.stopIn === point) await askStop(person);
    if (knobs.fails === point) throw new Refused("It broke off.");
  };
  const handler: AssistantProposalHandler<object, { made: true }> = {
    kind: "setup_round",
    holdMinutes: knobs.hold ? 5 : 0,
    check: async () => { await at("check"); return { readBack: "Do it?", facts: 1 }; },
    run: async (_a, _args, made) => {
      state.made = true;
      await made?.({ made: true });
      await at("run");
      return { made: true };
    },
    drop: async () => {
      if (knobs.dropFails) throw new Error("busy");
      state.waiting = false;
    },
    ...(knobs.undo === "none" ? {} : {
      undo: async () => {
        if (knobs.undo === "throws") throw new Error("could not");
        if (knobs.undo === "stays") return { words: "Ada is still in.", stays: "Ada" };
        state.made = false;
        return { words: "Taken back." };
      },
    }),
  };
  return { state, handlers: { setup_round: handler as unknown as AssistantProposalHandler<never, unknown> }, handler };
}

function breakFinish(how: "broken" | "once") {
  const real = db().rpc.bind(db());
  let failed = 0;
  vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: never) =>
    name === "assistant_proposal_finish" && (how === "broken" || failed++ === 0) ? Promise.resolve({ data: null, error: { message: "broken" } }) : real(name, args)) as never);
}

async function confirmed(knobs: Knobs) {
  const s = await setup();
  const t = stub(s.me, knobs);
  const p = await proposeChange(s.key, t.handler, {});
  t.state.proposed = true;
  const { data } = await db().from("assistant_proposals").select("created_at").eq("person_id", s.me).single();
  await db().from("assistant_proposals").update({ created_at: new Date(Date.parse(data!.created_at) - 6000).toISOString() }).eq("person_id", s.me);
  if (knobs.finish) breakFinish(knobs.finish);
  const answer = await confirmAssistantProposal(s.key, p.id, t.handlers).then((a) => a.state, (e: Error) => e.message);
  return { ...s, ...t, p, answer };
}

async function release(s: Awaited<ReturnType<typeof confirmed>>) {
  s.state.releasing = true;
  await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString(), notified_at: new Date().toISOString() }).eq("person_id", s.me).eq("state", "held");
  await releaseHeldProposals(s.handlers);
}

const listed = async (s: Awaited<ReturnType<typeof confirmed>>) => (await assistantActions(s.person, s.handlers))[0];
const LOOK = "Not everything could be taken back";

// Every exit of a confirm that runs at once.
describe("the confirm", () => {
  it.each<[string, Knobs, string, boolean, boolean]>([
    // name, knobs, what the confirm answers (part of it), still made, still waiting
    ["done, nobody stopped", {}, "done", true, true],
    ["refused before the run, stopped", { stopIn: "check", fails: "check" }, "It broke off.", false, false],
    ["refused before the run, stopped, the drop fails", { stopIn: "check", fails: "check", dropFails: true }, LOOK, false, true],
    ["refused before the run, not writable", { fails: "check", finish: "broken" }, "It broke off.", false, false],
    ["run broke off, stopped", { stopIn: "run", fails: "run" }, "It broke off.", false, false],
    ["run broke off, stopped, the undo fails", { stopIn: "run", fails: "run", undo: "throws" }, LOOK, true, false],
    ["run broke off, stopped, something stays", { stopIn: "run", fails: "run", undo: "stays" }, "Ada is still in.", true, false],
    ["run broke off, stopped, no way back", { stopIn: "run", fails: "run", undo: "none" }, "cannot be taken back", true, false],
    ["run broke off, stopped, not writable", { stopIn: "run", fails: "run", finish: "broken" }, "It broke off.", false, false],
    ["done, stopped during the run", { stopIn: "run" }, "stopped", false, false],
    ["done, stopped, writing fails once", { stopIn: "run", finish: "once" }, "stopped", false, false],
    ["done, stopped, not writable", { stopIn: "run", finish: "broken" }, "stopped", false, false],
    ["done, stopped, the undo fails", { stopIn: "run", undo: "throws" }, "done", true, false],
    ["done, stopped, something stays", { stopIn: "run", undo: "stays" }, "done", true, false],
    ["done, stopped, no way back", { stopIn: "run", undo: "none" }, "done", true, false],
  ])("%s", async (_name, knobs, says, made, waiting) => {
    const s = await confirmed(knobs);
    expect(s.answer).toContain(says);
    expect(s.state).toMatchObject({ made, waiting });
    // What stays after a stop says so on the person's list.
    if (knobs.stopIn && made && !knobs.fails) expect((await listed(s)).why).toContain("was not taken back");
  });

  it.each<[string, Knobs, string]>([
    ["held, the notice aside", { hold: true }, "held"],
    ["holding, not writable as failed", { hold: true, finish: "broken" }, "held"],
  ])("%s", async (_name, knobs, says) => {
    expect((await confirmed(knobs)).answer).toBe(says);
  });

  it("stops what was held although the answer of the hold was lost and writing fails", async () => {
    const s = await setup();
    const t = stub(s.me, { hold: true });
    const p = await proposeChange(s.key, t.handler, {});
    t.state.proposed = true;
    await db().from("assistant_proposals").update({ created_at: new Date(Date.now() - 6000).toISOString() }).eq("person_id", s.me);
    const real = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: never) => {
      if (name === "assistant_proposal_finish") return Promise.resolve({ data: null, error: { message: "broken" } });
      if (name === "assistant_proposal_hold") return real(name, args).then(() => ({ data: null, error: { message: "lost" } }));
      return real(name, args);
    }) as never);
    await expect(confirmAssistantProposal(s.key, p.id, t.handlers)).rejects.toThrow();
    expect((await row(s.me)).state).toBe("stopped");
    expect(t.state.waiting).toBe(false);
  });
});

describe("the release job", () => {
  it.each<[string, Knobs, string, boolean, boolean]>([
    // name, knobs, state of the row afterwards, still made, still waiting
    ["sent, nobody stopped", {}, "done", true, true],
    ["stopped before the run", { stopIn: "check" }, "stopped", false, false],
    ["stopped before the run, the drop fails", { stopIn: "check", dropFails: true }, "failed", false, true],
    ["refused, stopped", { stopIn: "check", fails: "check" }, "failed", false, false],
    ["run broke off, stopped", { stopIn: "run", fails: "run" }, "failed", false, false],
    ["sent, stopped during the run", { stopIn: "run" }, "done", false, false],
    ["sent, stopped, writing fails once", { stopIn: "run", finish: "once" }, "done", false, false],
    ["sent, stopped, not writable", { stopIn: "run", finish: "broken" }, "confirmed", false, false],
    ["sent, stopped, the undo fails", { stopIn: "run", undo: "throws" }, "done", true, false],
    ["sent, stopped, something stays", { stopIn: "run", undo: "stays" }, "done", true, false],
  ])("%s", async (_name, knobs, state, made, waiting) => {
    const s = await confirmed({ ...knobs, hold: true, finish: undefined });
    if (knobs.finish) breakFinish(knobs.finish);
    await release(s);
    const r = await row(s.me);
    expect(r.state).toBe(state);
    expect(s.state).toMatchObject({ made, waiting });
    if (made && knobs.stopIn) expect((await listed(s)).why).toContain("was not taken back");
    if (waiting && knobs.stopIn) expect((await listed(s)).why).toContain("could not be removed");
  });
});

describe("an undo, and \"This was not me\"", () => {
  it.each<[string, Knobs, string, Partial<Record<"stopped" | "undone" | "stays" | "failed" | "pending", number>>]>([
    // name, knobs, what undo answers, what "This was not me" counts
    ["done", {}, "undone", { undone: 1 }],
    ["something stays", { undo: "stays" }, "stays", { stays: 1 }],
    ["no way back", { undo: "none" }, "stays", { stays: 1 }],
    ["the undo fails", { undo: "throws" }, "could not", { failed: 1 }],
    ["the drop fails", { dropFails: true }, "Not everything", { failed: 1 }],
    ["held", { hold: true }, "stopped", { stopped: 1 }],
    ["held, the drop fails", { hold: true, dropFails: true }, "Not everything", { failed: 1 }],
  ])("%s", async (_name, knobs, says, counts) => {
    for (const how of ["undo", "not me"] as const) {
      const s = await confirmed(knobs);
      if (how === "undo") expect(await undoConfirmed(s.key, s.p.id, s.handlers).then((o) => o.outcome, (e: Error) => e.message)).toContain(says);
      else expect(await thisWasNotMe(s.person, (await row(s.me)).id, s.handlers)).toMatchObject({ stopped: 0, undone: 0, stays: 0, failed: 0, pending: 0, ...counts });
    }
  });

  it("answers pending while it is being run, and takes nothing", async () => {
    const s = await confirmed({});
    await db().from("assistant_proposals").update({ state: "confirmed" }).eq("person_id", s.me);
    expect((await undoConfirmed(s.key, s.p.id, s.handlers)).outcome).toBe("pending");
    expect(await thisWasNotMe(s.person, (await row(s.me)).id, s.handlers)).toMatchObject({ pending: 1, undone: 0 });
    expect(s.state.made).toBe(true);
  });

  it("says it stays when it is more than a day old, or how far it got is not known", async () => {
    const old = await confirmed({});
    await db().from("assistant_proposals").update({ confirmed_at: new Date(Date.now() - 90_000_000).toISOString() }).eq("person_id", old.me);
    expect((await undoConfirmed(old.key, old.p.id, old.handlers)).outcome).toBe("stays");
    const lost = await confirmed({});
    await db().from("assistant_proposals").update({ state: "failed", made: null, result: null }).eq("person_id", lost.me);
    expect((await undoConfirmed(lost.key, lost.p.id, lost.handlers)).outcome).toBe("stays");
  });

  it("works on a second try after an undo or a drop failed, and then has nothing left", async () => {
    const s = await confirmed({ undo: "throws" });
    await expect(undoConfirmed(s.key, s.p.id, s.handlers)).rejects.toThrow("could not");
    expect((await row(s.me)).undone_at).toBeNull();
    const fixed = stub(s.me, {});
    expect((await undoConfirmed(s.key, s.p.id, fixed.handlers)).outcome).toBe("undone");
    expect((await undoConfirmed(s.key, s.p.id, fixed.handlers)).outcome).toBe("nothing");
  });
});

describe("what a broken-off or failed run leaves in the list", () => {
  it("offers a stopped one again until its clean-up has worked, and the job retries it", async () => {
    const knobs: Knobs = { hold: true, dropFails: true };
    const s = await confirmed(knobs);
    await expect(undoConfirmed(s.key, s.p.id, s.handlers)).rejects.toThrow("Not everything");
    expect(await listed(s)).toMatchObject({ state: "stopped", clearing: true, canUndo: true });
    knobs.dropFails = false;
    await retryOwedDrops(s.handlers);
    expect(s.state.waiting).toBe(false);
    expect(await listed(s)).toMatchObject({ clearing: false, canUndo: false });
  });

  it("does not read an undo that was broken off as undone, and it can be tried again", async () => {
    const s = await confirmed({});
    await db().from("assistant_proposals").update({ undo_started_at: new Date(Date.now() - 600_000).toISOString() }).eq("person_id", s.me);
    expect(await listed(s)).toMatchObject({ state: "done", uncertain: true, canUndo: true });
    expect((await undoConfirmed(s.key, s.p.id, s.handlers)).outcome).toBe("undone");
    expect(await listed(s)).toMatchObject({ state: "undone", uncertain: false });
  });

  it("takes nothing while another undo runs", async () => {
    const s = await confirmed({});
    await db().from("assistant_proposals").update({ undo_started_at: new Date().toISOString() }).eq("person_id", s.me);
    expect((await undoConfirmed(s.key, s.p.id, s.handlers)).outcome).toBe("pending");
    expect(s.state.made).toBe(true);
  });

  it("reads a killed run as not certain, not as not done", async () => {
    const s = await confirmed({ hold: true });
    await db().from("assistant_proposals").update({ state: "failed" }).eq("person_id", s.me);
    expect(await listed(s)).toMatchObject({ state: "failed", uncertain: true });
  });

  it("does not answer stopped for what the release job has sent meanwhile", async () => {
    const real = db().rpc.bind(db());
    vi.spyOn(db(), "rpc").mockImplementation(((name: string, args: never) => {
      if (name !== "assistant_proposal_stop") return real(name, args);
      return db().from("assistant_proposals").update({ state: "done" }).eq("id", (args as { p_id: string }).p_id).then(() => ({ data: null, error: null }));
    }) as never);
    const s = await setup();
    const t = stub(s.me, { hold: true });
    const p = await proposeChange(s.key, t.handler, {});
    t.state.proposed = true;
    await db().from("assistant_proposals").update({ created_at: new Date(Date.now() - 6000).toISOString() }).eq("person_id", s.me);
    // A notice that cannot be sent is what makes the confirm try to stop it.
    t.handler.notice = () => ({ what: "a change" });
    const noMail = { sendMail: async () => { throw new Error("no mail"); } } as never;
    expect((await confirmAssistantProposal(s.key, p.id, t.handlers, noMail)).state).toBe("done");
  });

  it("leaves the claim of an undo that took over where it is", async () => {
    const s = await confirmed({});
    const other = new Date(Date.now() + 1000).toISOString();
    s.handler.undo = async () => {
      // As after five minutes: another run has claimed it since.
      await db().from("assistant_proposals").update({ undo_started_at: other }).eq("person_id", s.me);
      throw new Error("could not");
    };
    await expect(undoConfirmed(s.key, s.p.id, s.handlers)).rejects.toThrow("could not");
    expect(Date.parse((await row(s.me)).undo_started_at as string)).toBe(Date.parse(other));
  });

  it("says to look in Ziffr once an unfinished undo can no longer be tried again", async () => {
    const s = await confirmed({});
    const old = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await db().from("assistant_proposals").update({ confirmed_at: old, undo_started_at: old }).eq("person_id", s.me);
    const line = await listed(s);
    expect(line).toMatchObject({ canUndo: false, uncertain: true });
    expect(line.why).toContain("Look in Ziffr");
    expect(line.why).not.toContain("Try again");
  });

  it("names as still in only who joined", async () => {
    for (const joined of [true, false]) {
      const s = await confirmed({});
      s.handler.undo = async () => ({ words: "It stays.", stays: "Ada", joined });
      const counts = await thisWasNotMe(s.person, (await row(s.me)).id, s.handlers);
      expect(counts).toMatchObject(joined ? { stays: 1, stillIn: ["Ada"], kept: [] } : { stays: 1, stillIn: [], kept: ["It stays."] });
    }
  });
});
