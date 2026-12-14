// The Showcase Visit against the real database (spec 0098, #2400; GLOSSARY: Showcase Visit): a one-time link signs a made-up person in
// to one Showcase, once; nothing else can be reached with it, and no real account is ever linked to a made-up profile.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { createAccessKey } from "./access-keys";
import { addWorkspaceToConnection, approveConnection } from "./assistant-connections";
import { makeCalendarLink } from "./calendar-links";
import { db } from "./db";
import { inviteByEmail } from "./invitations";
import { assertNotMadeUp } from "./made-up-person";
import { createPersonalWebhook } from "./personal-webhooks";
import { setMyAppearance, updateMyProfile } from "./profile";
import { makeSpreadsheetLink } from "./spreadsheet-links";
import { createViewLink } from "./view-links";
import { createWebhook } from "./webhooks";
import { deleteWorkspaceNow } from "./workspace-deletion-request";
import { applyShowcase, teardownShowcase } from "./showcase-runner";
import { enterShowcase, leaveShowcase, makeShowcaseLink, showcasePeople, showcaseVisitOf, switchShowcasePerson } from "./showcase-visit";
import { getMetrics } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `v${randomUUID().slice(0, 8)}`;
const OTHER = `w${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setSwitch = async (on: boolean) => { await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: on ? "true" : "false" })); };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
type Made = { id: string; email: string; name: string; made_up_in: string };
const madeUp = async (showcase: string) => {
  const ws = (await must(db().from("workspaces").select("id, showcase_slug").eq("showcase_id", showcase))) as { id: string; showcase_slug: string }[];
  const people = (await must(db().from("profiles").select("id, email, name, made_up_in").in("made_up_in", ws.map((w) => w.id)))) as Made[];
  return { ws, people };
};
const who = (people: Made[], ws: { id: string; showcase_slug: string }[], slug: string) => people.find((p) => p.made_up_in === ws.find((w) => w.showcase_slug === slug)!.id)!;

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Visit admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await setSwitch(true);
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); // the fund example places offered widgets, which the core allows only with Offers on
  await applyShowcase(admin, ID, file, ctx);
  await applyShowcase(admin, OTHER, file, ctx);
}, 120_000);
afterAll(async () => {
  for (const s of [ID, OTHER]) await teardownShowcase(admin, s).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
});

describe("the Showcase Visit link", () => {
  it("works once, then refuses; the secret is kept only as a hash", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const link = await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email });
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = (await must(db().from("showcase_visit_links").select("token_hash").eq("person_id", p.id))) as { token_hash: string }[];
    expect(stored.map((r) => r.token_hash)).toContain(sha(link.token));
    expect(JSON.stringify(stored)).not.toContain(link.token);
    const entry = await enterShowcase(link.token);
    expect(entry?.personId).toBe(p.id);
    expect(entry?.showcase).toBe(ID);
    expect(await enterShowcase(link.token)).toBeNull();
    // The session answers while it lives, and not after it is left.
    expect((await showcaseVisitOf(entry!.secret))?.personId).toBe(p.id);
    await leaveShowcase(entry!.secret);
    expect(await showcaseVisitOf(entry!.secret)).toBeNull();
    // The Audit Log of the Workspace says who made the link and that it was used.
    const kinds = ((await must(db().from("audit_events").select("kind").eq("workspace_id", p.made_up_in))) as { kind: string }[]).map((r) => r.kind);
    expect(kinds).toContain("showcase.link_made");
    expect(kinds).toContain("showcase.signed_in");
  });

  it("an expired link refuses, and so does a made-up token", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const link = await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email, minutes: 1 });
    await must(db().from("showcase_visit_links").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("token_hash", sha(link.token)));
    expect(await enterShowcase(link.token)).toBeNull();
    expect(await enterShowcase("x".repeat(43))).toBeNull();
    expect(await enterShowcase("short")).toBeNull();
    await expect(makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email, minutes: 61 })).rejects.toThrow(/1 to 60/);
  });

  it("refuses the wrong person: a real profile, one of another Showcase, an unknown address; and anyone but an Installation Admin", async () => {
    const { ws, people } = await madeUp(ID);
    const other = await madeUp(OTHER);
    const p = who(people, ws, "fund");
    const real = await must(db().from("profiles").insert({ id: `t-${randomUUID()}`, name: "Real", role: "", color: "#000", email: `real-${randomUUID()}@example.test` }).select("id, email").single());
    await expect(makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: real!.email })).rejects.toThrow(/made-up person/);
    await expect(makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: who(other.people, other.ws, "fund").email })).rejects.toThrow(/made-up person/);
    await expect(makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "no-such", email: p.email })).rejects.toThrow(/no such Workspace/);
    await expect(makeShowcaseLink({ personId: "t-nobody" }, { showcase: ID, workspaceSlug: "fund", email: p.email })).rejects.toThrow(/Installation Admins/);
    await db().from("profiles").delete().eq("id", real!.id);
  });

  it("refuses everything while the Showcases are switched off", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const link = await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email });
    const live = await enterShowcase((await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email })).token);
    await setSwitch(false);
    await expect(makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email })).rejects.toThrow(/switched off/);
    expect(await enterShowcase(link.token)).toBeNull();
    expect(await showcaseVisitOf(live!.secret)).toBeNull();
    await setSwitch(true);
    expect((await showcaseVisitOf(live!.secret))?.personId).toBe(p.id);
  });

  it("the database's own session check obeys the switch, which is all the middleware asks", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const entry = (await enterShowcase((await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email })).token))!;
    const check = async () => ((await must(db().rpc("showcase_visit_check", { p_session_hash: sha(entry.secret) }))) as unknown[]).length;
    expect(await check()).toBe(1);
    await setSwitch(false);
    expect(await check()).toBe(0);
    await setSwitch(true);
  });

  it("deletes sessions over for a day when a link is used or a person switched, and caps the switches of one visit", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const enter = async () => (await enterShowcase((await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email })).token))!;
    const longAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const rows = async (secret: string) => ((await must(db().from("showcase_visit_sessions").select("id").eq("secret_hash", sha(secret)))) as unknown[]).length;
    const ended = await enter();
    await must(db().from("showcase_visit_sessions").update({ revoked_at: longAgo }).eq("secret_hash", sha(ended.secret)));
    const live = await enter();
    expect(await rows(ended.secret)).toBe(0);
    const old = await enter();
    await must(db().from("showcase_visit_sessions").update({ revoked_at: longAgo }).eq("secret_hash", sha(old.secret)));
    await must(db().from("showcase_visit_sessions").update({ switches: 199 }).eq("secret_hash", sha(live.secret)));
    const last = await switchShowcasePerson(live.secret, p.id);
    expect(await rows(old.secret)).toBe(0);
    await expect(switchShowcasePerson(last.secret, p.id)).rejects.toThrow();
    expect((await showcaseVisitOf(last.secret))?.personId).toBe(p.id);
  });

  it("no real account can be linked to a made-up profile", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const { error } = await db().from("profiles").update({ auth_user_id: randomUUID() }).eq("id", p.id);
    expect(error).not.toBeNull();
  });
});

describe("what a Showcase session reaches", () => {
  it("lists only the people of its own Showcase, and switches only among them", async () => {
    const { ws, people } = await madeUp(ID);
    const other = await madeUp(OTHER);
    const p = who(people, ws, "fund");
    const entry = (await enterShowcase((await makeShowcaseLink(admin, { showcase: ID, workspaceSlug: "fund", email: p.email })).token))!;
    const list = await showcasePeople(entry.secret);
    expect(list.length).toBeGreaterThan(1);
    expect(list.every((l) => ws.some((w) => w.id === l.workspaceId))).toBe(true);
    const foreign = who(other.people, other.ws, "fund");
    await expect(switchShowcasePerson(entry.secret, foreign.id)).rejects.toThrow();
    const real = who(people, ws, "alder-software");
    const next = await switchShowcasePerson(entry.secret, real.id);
    expect(next.personId).toBe(real.id);
    // The old session ended with the switch, and the new one does not outlive it.
    expect(await showcaseVisitOf(entry.secret)).toBeNull();
    expect((await showcaseVisitOf(next.secret))?.personId).toBe(real.id);
    expect(new Date(next.expiresAt).getTime()).toBeLessThanOrEqual(new Date(entry.expiresAt).getTime());
    expect(await showcasePeople("y".repeat(43))).toEqual([]);
  });

  it("the person belongs to Workspaces of this Showcase only, and the core serves their data and nobody else's", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const memberships = (await must(db().from("memberships").select("workspace_id").eq("user_id", p.id))) as { workspace_id: string }[];
    expect(memberships.length).toBeGreaterThan(0);
    expect(memberships.every((m) => ws.some((w) => w.id === m.workspace_id))).toBe(true);
    const real = await workspace("Real Workspace");
    const plain = real.id;
    const { error: into } = await db().from("memberships").insert({ workspace_id: plain, user_id: p.id, role: "member" });
    // A real Workspace cannot take a made-up person: the database refuses it, so no visit can reach it.
    expect(into).not.toBeNull();
    const after = (await must(db().from("memberships").select("workspace_id").eq("user_id", p.id).eq("workspace_id", plain))) as unknown[];
    expect(after.length).toBe(0);
    await real.cleanup();
    expect((await getMetrics(p.made_up_in)).length).toBeGreaterThan(0);
  });
});

describe("what a made-up person never does, whichever page asks (the core refuses)", () => {
  it("makes no Webhook, assistant connection, invitation, link or profile change, and no key", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const actor = { personId: p.id, workspaceId: p.made_up_in, role: "owner" as const };
    await expect(createWebhook(actor, { name: "w", url: "https://example.test/hook" })).rejects.toThrow(/made-up person cannot make a Webhook/);
    await expect(createPersonalWebhook(actor, { name: "w", url: "https://example.test/hook" })).rejects.toThrow(/made-up person cannot make a Webhook/);
    await expect(approveConnection(actor, {}, { scopes: [] } as never)).rejects.toThrow(/made-up person cannot connect an assistant/);
    await expect(addWorkspaceToConnection(actor, { keyId: 1 }, p.made_up_in, [])).rejects.toThrow(/made-up person cannot connect an assistant/);
    await expect(inviteByEmail(actor, { email: `x-${randomUUID()}@example.test`, role: "member" }, undefined, false)).rejects.toThrow(/made-up person cannot invite anyone/);
    await expect(createViewLink(actor, "dashboard", 1, { label: "l", expires: "2099-01-01", frozen: false })).rejects.toThrow(/made-up person cannot make a View Link/);
    await expect(makeCalendarLink(actor)).rejects.toThrow(/made-up person cannot make a Calendar Link/);
    await expect(makeSpreadsheetLink(actor, "s", [])).rejects.toThrow(/made-up person cannot make a Spreadsheet Link/);
    await expect(updateMyProfile(actor, { name: "Someone else" })).rejects.toThrow(/made-up person cannot change a profile/);
    await expect(setMyAppearance(actor, "dark")).rejects.toThrow(/made-up person cannot change a profile/);
    await expect(createAccessKey(actor, { name: "k", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) })).rejects.toThrow(/made-up person|Showcase Workspace/);
    expect((await db().from("profiles").select("name").eq("id", p.id).single()).data?.name).toBe(p.name);
  });

  it("a made-up Owner cannot delete the Showcase Workspace", async () => {
    const { ws, people } = await madeUp(ID);
    const p = who(people, ws, "fund");
    const actor = { personId: p.id, workspaceId: p.made_up_in, role: "owner" as const };
    await expect(deleteWorkspaceNow(actor, "Example Fund")).rejects.toThrow(/Showcase Workspace is removed with the Showcase command/);
    expect((await db().from("workspaces").select("id").eq("id", p.made_up_in).maybeSingle()).data?.id).toBe(p.made_up_in);
  });

  it("a real person is not refused by the same check", async () => {
    const real = await workspace("Real person check");
    const sara = await real.person("owner");
    await expect(assertNotMadeUp({ personId: sara }, "do it")).resolves.toBeUndefined();
    await real.cleanup();
  });
});
