// Accepts Offers against the real database (spec 0088 ticket 3, #1992; GLOSSARY: Accepts Offers, Offer): who may switch it,
// that switching off ends every live Offer to the Workspace and only those, what the Audit Log says, and that a withdrawn
// Offer never comes back.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor, KeyActor } from "./actor";
import { Forbidden, Refused } from "./actor";
import { offersAreOn, setAcceptsOffers, workspaceAcceptsOffers } from "./accepts-offers";
import { db } from "./db";
import { readOfferedMetrics } from "./offered-metrics";
import { forgetWorkspaceKey } from "./workspace-keys";
import { opened, organisationIdOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 91).toString("base64");
  await db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }).throwOnError();
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS").throwOnError();
  for (const c of cleanups.splice(0).reverse()) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** A source Workspace with two Metrics, and a target of its Organisation that accepts Offers, with one person per role. */
async function setup(accepts = true) {
  const src = await workspace("Source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  await src.person("owner");
  const m1 = await src.metric(owner, { name: "Pipeline" });
  const m2 = await src.metric(owner, { name: "Churn" });
  await src.value(m1.id, "2026-01-01", 10);
  const target = randomUUID();
  const org = await organisationIdOf(src.id);
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: org, accepts_offers: accepts }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const ownerId = await person("owner");
  const actor = (id: string, role: Actor["role"]): Actor => ({ personId: id, workspaceId: target, role });
  const offer = async (metric: number, over: Record<string, unknown> = {}, to = target) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: to, metric_id: metric, created_by: owner, ...over }).select("id").single())) as { id: string };
  const rows = async () => (await must(db().from("offers").select("id, target_workspace_id, withdrawn_at, metric_id"))) as { id: string; target_workspace_id: string; withdrawn_at: string | null; metric_id: number }[];
  const audits = async () => (await opened("audit_events", target, await must(db().from("audit_events").select("*").eq("workspace_id", target).eq("kind", "workspace.accepts_offers_changed").order("id")))) as { kind: string; details: Record<string, unknown> }[];
  return { src, owner, m1, m2, target, org, person, ownerId, actor, offer, rows, audits, me: actor(ownerId, "owner") };
}

describe("setAcceptsOffers", () => {
  it("is not switched on while Offers are off, not even as a check, and can always be switched off", async () => {
    const s = await setup(true);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS").throwOnError();
    await expect(setAcceptsOffers({ ...s.me, checkOnly: true }, true)).rejects.toThrow(Refused);
    await expect(setAcceptsOffers(s.me, true)).rejects.toThrow("not available");
    expect(await setAcceptsOffers(s.me, false)).toMatchObject({ on: false });
  });

  it("lets the Owner switch it on and off, and refuses everyone else", async () => {
    const s = await setup(false);
    expect(await workspaceAcceptsOffers(s.me)).toBe(false);
    expect(await setAcceptsOffers(s.me, true)).toEqual({ on: true, ended: 0 });
    expect(await workspaceAcceptsOffers(s.me)).toBe(true);
    for (const role of ["admin", "member", "guest"] as const) {
      await expect(setAcceptsOffers(s.actor(await s.person(role), role), false)).rejects.toThrow(Forbidden);
    }
    const key: KeyActor = { ...s.me, key: { id: randomUUID(), scopes: ["read", "write"] } };
    await expect(setAcceptsOffers(key, false)).rejects.toThrow(Forbidden);
    // A person of another Workspace who is no member here is refused, whatever role their own Workspace gives them.
    const outsider = s.actor(s.owner, "member");
    await expect(setAcceptsOffers(outsider, false)).rejects.toThrow(Forbidden);
    expect(await workspaceAcceptsOffers(s.me)).toBe(true);
    expect(await setAcceptsOffers(s.me, false)).toEqual({ on: false, ended: 0 });
    expect(await workspaceAcceptsOffers(s.me)).toBe(false);
  });

  it("refuses an Offer to a Workspace that does not accept, and ends none that a switch-off raced", async () => {
    const s = await setup(false);
    const refused = await db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.m1.id, created_by: s.owner });
    expect(refused.error?.code).toBe("ZF490");
    expect(refused.error?.message).toContain("does not accept");
    await setAcceptsOffers(s.me, true);
    await s.offer(s.m1.id);
    await setAcceptsOffers(s.me, false);
    // After the switch-off no Offer can be made (the insert waits for the switch's row lock, then sees it off) ...
    expect((await db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: s.m2.id, created_by: s.owner })).error?.code).toBe("ZF490");
    // ... and switching on again finds no live Offer to this Workspace.
    await setAcceptsOffers(s.me, true);
    expect((await s.rows()).filter((r) => r.target_workspace_id === s.target && r.withdrawn_at === null)).toEqual([]);
  });

  it("writes the Audit Log entry in the same step as the switch", async () => {
    const s = await setup(false);
    await setAcceptsOffers(s.me, true);
    expect((await s.audits()).map((a) => a.details)).toEqual([{ to: "on", ended: 0 }]);
    // Called without a person's name the entry is still made, never lost.
    await must(db().rpc("set_accepts_offers", { p_workspace: s.target, p_on: false, p_by: s.ownerId, p_by_name: "" }));
    expect((await s.audits()).map((a) => a.details)).toEqual([{ to: "on", ended: 0 }, { to: "off", ended: 0 }]);
  });

  it("checks the value is a boolean", async () => {
    const s = await setup();
    for (const bad of ["true", 1, null, undefined, {}]) await expect(setAcceptsOffers(s.me, bad)).rejects.toThrow("on or off");
    expect(await workspaceAcceptsOffers(s.me)).toBe(true);
  });

  it("refuses switching on in a Practice or a Trial Workspace, but lets it be switched off", async () => {
    const s = await setup(false);
    await must(db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86400000).toISOString() }).eq("id", s.target));
    await expect(setAcceptsOffers(s.me, true)).rejects.toThrow(Forbidden);
    expect(await workspaceAcceptsOffers(s.me)).toBe(false);
    // A Practice Workspace is marked when it is made (the mark is fixed afterwards).
    const practice = randomUUID();
    await must(db().from("workspaces").insert({ id: practice, name: "Practice", organisation_id: s.org, practice_for: s.ownerId }));
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", practice); });
    await expect(setAcceptsOffers({ ...s.me, workspaceId: practice }, true)).rejects.toThrow(Forbidden);
    // Switching off is always allowed, and a Workspace that already accepts (before it became a Trial) can be switched off.
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.target));
    await expect(setAcceptsOffers(s.me, false)).resolves.toEqual({ on: false, ended: 0 });
    await expect(setAcceptsOffers({ ...s.me, workspaceId: "d3e00000-0000-4000-8000-000000000001" }, true)).rejects.toThrow(Forbidden);
  });

  it("ends every live Offer to this Workspace when switched off, and only those", async () => {
    const s = await setup();
    const other = randomUUID();
    await must(db().from("workspaces").insert({ id: other, name: "Other", organisation_id: s.org, accepts_offers: true }));
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", other); });
    const live1 = await s.offer(s.m1.id);
    const live2 = await s.offer(s.m2.id);
    const toOther = await s.offer(s.m1.id, {}, other);
    const before = new Date(Date.now() - 86400000).toISOString();
    const gone = await s.offer(s.m2.id, {}, other); await must(db().from("offers").update({ withdrawn_at: before }).eq("id", gone.id));
    const old = await s.offer(s.m2.id, { withdrawn_at: before }); // already withdrawn, to this target: its time stays

    expect(await setAcceptsOffers(s.me, false)).toEqual({ on: false, ended: 2 });
    const rows = await s.rows();
    const at = (id: string) => rows.find((r) => r.id === id)!.withdrawn_at;
    expect(at(live1.id)).not.toBeNull();
    expect(at(live2.id)).not.toBeNull();
    expect(at(toOther.id)).toBeNull();
    expect(new Date(at(gone.id)!).toISOString()).toBe(before);
    expect(new Date(at(old.id)!).toISOString()).toBe(before);
  });

  it("writes one Audit Log entry with the count and no names, and nothing when nothing changes", async () => {
    const s = await setup();
    await s.offer(s.m1.id); await s.offer(s.m2.id);
    expect(await setAcceptsOffers(s.me, true)).toEqual({ on: true, ended: 0 }); // already on
    expect(await s.audits()).toEqual([]);
    await setAcceptsOffers(s.me, false);
    await expect(setAcceptsOffers(s.me, false)).resolves.toEqual({ on: false, ended: 0 }); // already off
    const log = await s.audits();
    expect(log).toHaveLength(1);
    expect(log[0]!.details).toEqual({ to: "off", ended: 2 });
    const text = JSON.stringify(log);
    expect(text).not.toContain("Pipeline");
    expect(text).not.toContain("Churn");
    expect(text).not.toContain("Source dept");
  });

  it("stops reads, and switching on again does not bring a withdrawn Offer back", async () => {
    const s = await setup();
    await s.offer(s.m1.id);
    const member = s.actor(await s.person("member"), "member");
    expect((await readOfferedMetrics(member, [s.m1.id], "member"))[s.m1.id]).toBeTruthy();
    await setAcceptsOffers(s.me, false);
    expect((await readOfferedMetrics(member, [s.m1.id], "member"))[s.m1.id] ?? null).toBeNull();
    await setAcceptsOffers(s.me, true);
    expect((await readOfferedMetrics(member, [s.m1.id], "member"))[s.m1.id] ?? null).toBeNull();
    expect((await s.rows()).filter((r) => r.target_workspace_id === s.target).every((r) => r.withdrawn_at !== null)).toBe(true);
  });
});

describe("offersAreOn", () => {
  it("is off unless the Installation says so", async () => {
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await offersAreOn()).toBe(false);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
    expect(await offersAreOn()).toBe(true);
  });
});
