// A person's Delivery Preference is account-wide (GLOSSARY: Delivery Preference), against the database: their override for
// one Workspace beats their account-wide choice, which beats the team default, which beats email; a Workspace they join
// later follows the account-wide choice; removing an override brings it back; nobody sets or reads another person's; and a
// way the Workspace cannot send by is skipped, so the message goes by the next choice and is not lost.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { waysFor } from "./deliveries";
import { myDeliverySettings } from "./profile";
import { setPreference } from "./questions";
import { ownWays } from "./own-ways";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ann = await w.person("member");
  return { w, sara, ann, annAct: w.actor(ann, "member"), saraAct: w.actor(sara, "owner") };
}

describe("resolution order", () => {
  it("override, then account-wide, then the team's default, then email", async () => {
    const { w, ann, annAct, saraAct } = await setup();
    expect(await waysFor(w.id, ann, "task")).toEqual(["email"]);
    await setPreference(saraAct, null, "task", "slack");
    expect(await waysFor(w.id, ann, "task")).toEqual(["slack"]);
    await setPreference(annAct, ann, "task", "email", "account");
    expect(await waysFor(w.id, ann, "task")).toEqual(["email"]);
    await setPreference(annAct, ann, "task", "telegram");
    expect(await waysFor(w.id, ann, "task")).toEqual(["telegram"]);
    // Removing the override brings the account-wide choice back.
    await setPreference(annAct, ann, "task", null);
    expect(await waysFor(w.id, ann, "task")).toEqual(["email"]);
    const rows = await db().from("delivery_preferences").select("workspace_id").eq("user_id", ann);
    expect(rows.data).toEqual([{ workspace_id: null }]);
  });

  it("a Workspace joined later follows the account-wide choice", async () => {
    const { w, ann, annAct } = await setup();
    await setPreference(annAct, ann, "question", "email", "account");
    const other = await workspace(); cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: ann, role: "member" });
    const owner = await other.person("owner");
    await setPreference(other.actor(owner, "owner"), null, "question", "slack");
    expect(await waysFor(other.id, ann, "question")).toEqual(["email"]);
    expect(await waysFor(w.id, ann, "question")).toEqual(["email"]);
  });

  it("an override here leaves the other Workspaces alone", async () => {
    const { w, ann, annAct } = await setup();
    await setPreference(annAct, ann, "update", "email", "account");
    const other = await workspace(); cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: ann, role: "member" });
    await setPreference(annAct, ann, "update", "telegram");
    expect(await waysFor(w.id, ann, "reply")).toEqual(["telegram"]);
    expect(await waysFor(other.id, ann, "reply")).toEqual(["email"]);
  });
});

describe("a way this Workspace cannot send by", () => {
  it("falls to the team's default, then email, and a Prompt to what reaches the person", async () => {
    const { w, ann, annAct, saraAct } = await setup();
    await setPreference(annAct, ann, "task", "slack", "account");
    await setPreference(annAct, ann, "reminder", ["slack", "email"], "account");
    // No Slack is connected in this Workspace.
    expect(await waysFor(w.id, ann, "task")).toEqual(["email"]);
    expect(await waysFor(w.id, ann, "prompt")).toEqual(["email"]);
    await setPreference(saraAct, null, "task", "telegram");
    expect(await waysFor(w.id, ann, "task")).toEqual(["telegram"]);
  });
});

describe("only the person's own", () => {
  it("nobody sets another person's account-wide choice, and the team's is never account-wide", async () => {
    const { ann, annAct, sara, saraAct } = await setup();
    await expect(setPreference(saraAct, ann, "task", "email", "account")).rejects.toBeInstanceOf(Forbidden);
    await expect(setPreference(annAct, sara, "task", "email", "account")).rejects.toBeInstanceOf(Forbidden);
    await expect(setPreference(annAct, ann, "task", "nonsense" as never, "account")).rejects.toBeInstanceOf(Forbidden);
    await expect(setPreference(annAct, null, "task", "email", "account")).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("delivery_preferences").select("id").eq("user_id", ann)).data).toEqual([]);
  });

  it("one person's account-wide choice does not reach another, and the page reads only the actor's", async () => {
    const { w, ann, annAct, sara, saraAct } = await setup();
    await setPreference(annAct, ann, "question", "email", "account");
    expect(await ownWays(w.id, sara)).toEqual([]);
    const mine = await myDeliverySettings(saraAct);
    expect(mine.account).toEqual([]);
    const own = await myDeliverySettings(annAct);
    expect(own.account).toEqual([{ kind: "question", connector: "email" }]);
    expect(own.mine).toEqual([]);
  });

  it("keeps one row per kind and position, and refuses a row for nobody", async () => {
    const { ann, annAct } = await setup();
    await setPreference(annAct, ann, "question", "email", "account");
    await setPreference(annAct, ann, "question", "email", "account");
    expect((await db().from("delivery_preferences").select("id").eq("user_id", ann).is("workspace_id", null)).data).toHaveLength(1);
    const { error } = await db().from("delivery_preferences").insert({ user_id: null, workspace_id: null, kind: "task", connector: "email", position: 0 });
    expect(error).not.toBeNull();
  });
});
