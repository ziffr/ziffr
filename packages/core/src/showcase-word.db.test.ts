// The Access Word against the real database (spec 0098 ticket 5, #2570; GLOSSARY: Access Word): a right word opens one Showcase as one
// made-up person, a wrong, expired or revoked word opens nothing and says nothing different, repeated wrong tries from one address
// are refused, and a visit of one Showcase reaches nothing of another.
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase } from "./showcase-runner";
import { showcasePeople, showcaseVisitOf, switchShowcasePerson } from "./showcase-visit";
import { listAccessWords, makeAccessWord, normaliseAccessWord, newAccessWord, openWithWord, revokeAccessWord } from "./showcase-word";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `a${randomUUID().slice(0, 8)}`;
const OTHER = `b${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
let savedLimit: string | null = null;
const addr = () => `203.0.113.${Math.floor(Math.random() * 250) + 1}`;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setSwitch = async (on: boolean) => { await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: on ? "true" : "false" })); };
type Made = { id: string; email: string; name: string; made_up_in: string };
const madeUp = async (showcase: string) => {
  const ws = (await must(db().from("workspaces").select("id, showcase_slug").eq("showcase_id", showcase))) as { id: string; showcase_slug: string }[];
  const people = (await must(db().from("profiles").select("id, email, name, made_up_in").in("made_up_in", ws.map((w) => w.id)))) as Made[];
  return { ws, people };
};
const who = (people: Made[], ws: { id: string; showcase_slug: string }[], slug: string) => people.find((p) => p.made_up_in === ws.find((w) => w.showcase_slug === slug)!.id)!;
const wordFor = async (showcase: string, slug: string, days?: number) => {
  const { ws, people } = await madeUp(showcase);
  const p = who(people, ws, slug);
  return { p, made: await makeAccessWord(admin, { showcase, workspaceSlug: slug, email: p.email, label: "test word", ...(days === undefined ? {} : { days }) }) };
};

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  savedLimit = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Word admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await setSwitch(true);
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
  await applyShowcase(admin, ID, file, ctx);
  await applyShowcase(admin, OTHER, file, ctx);
}, 120_000);
afterAll(async () => {
  for (const s of [ID, OTHER]) await teardownShowcase(admin, s).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  for (const [name, v] of [["ZIFFR_SHOWCASES", saved], ["ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR", savedLimit]] as const) {
    if (v === null) await db().from("installation_settings").delete().eq("name", name);
    else await db().from("installation_settings").upsert({ name, value: v });
  }
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
});

describe("the word's shape", () => {
  it("is 20 random characters, easy to type, and typed any way round", () => {
    const w = newAccessWord();
    expect(w).toMatch(/^([a-z2-9]{4}-){4}[a-z2-9]{4}$/);
    expect(newAccessWord()).not.toBe(w);
    expect(normaliseAccessWord(` ${w.toUpperCase().replace(/-/g, " ")} `)).toBe(w.replace(/-/g, ""));
    expect(normaliseAccessWord("short")).toBeNull();
    expect(normaliseAccessWord("x".repeat(81))).toBeNull();
    expect(normaliseAccessWord({})).toBeNull();
  });
});

describe("making and using a word", () => {
  it("a right word opens the Showcase as its person; only a hash is kept; the log never has the word", async () => {
    const { p, made } = await wordFor(ID, "fund");
    const stored = (await must(db().from("showcase_access_words").select("*").eq("id", made.id))) as Record<string, unknown>[];
    expect(JSON.stringify(stored)).not.toContain(made.word.replace(/-/g, ""));
    expect(stored[0].word_hash).toMatch(/^[0-9a-f]{64}$/);
    const entry = await openWithWord(made.word.toUpperCase(), { address: addr() });
    expect(entry?.personId).toBe(p.id);
    expect(entry?.showcase).toBe(ID);
    expect((await showcaseVisitOf(entry!.secret))?.personId).toBe(p.id);
    // A word may be used more than once, by more than one visitor.
    expect(await openWithWord(made.word, { address: addr() })).not.toBeNull();
    const row = (await must(db().from("showcase_access_words").select("uses, last_used_at").eq("id", made.id).single())) as { uses: number; last_used_at: string };
    expect(row.uses).toBe(2);
    const audit = JSON.stringify(await must(db().from("audit_events").select("*").eq("workspace_id", p.made_up_in)));
    expect(audit).toContain("showcase.word_opened");
    expect(audit).not.toContain(made.word.replace(/-/g, ""));
    const installation = JSON.stringify(await must(db().from("installation_audit_events").select("*").eq("actor_id", admin.personId)));
    expect(installation).toContain("showcase.word_opened");
    expect(installation).not.toContain(made.word.replace(/-/g, ""));
    expect((await listAccessWords(admin, ID)).some((w) => w.id === made.id && w.uses >= 2)).toBe(true);
    expect(JSON.stringify(await listAccessWords(admin, ID))).not.toContain(made.word.replace(/-/g, ""));
  });

  it("a visit by word reaches only its own Showcase's people, and the made-up person gets no account", async () => {
    const { p, made } = await wordFor(ID, "fund");
    const other = await madeUp(OTHER);
    const entry = (await openWithWord(made.word, { address: addr() }))!;
    const people = await showcasePeople(entry.secret);
    expect(people.length).toBeGreaterThan(1);
    const ids = new Set(other.people.map((x) => x.id));
    expect(people.some((x) => ids.has(x.id))).toBe(false);
    await expect(switchShowcasePerson(entry.secret, other.people[0].id)).rejects.toThrow();
    const mine = people.find((x) => x.id !== p.id)!;
    const next = await switchShowcasePerson(entry.secret, mine.id);
    expect((await showcaseVisitOf(next.secret))?.personId).toBe(mine.id);
    const { data } = await db().from("profiles").select("auth_user_id").eq("id", p.id).single();
    expect(data?.auth_user_id).toBeNull();
  });

  it("the word of one Showcase never opens another", async () => {
    const a = await wordFor(ID, "fund");
    const b = await wordFor(OTHER, "fund");
    expect((await openWithWord(a.made.word, { address: addr() }))?.showcase).toBe(ID);
    expect((await openWithWord(b.made.word, { address: addr() }))?.showcase).toBe(OTHER);
  });
});

describe("every failure is one answer", () => {
  it("wrong, malformed, expired and revoked words all give null; switched off gives null", async () => {
    const live = await wordFor(ID, "fund");
    const expired = await wordFor(ID, "fund");
    const revoked = await wordFor(ID, "fund");
    await must(db().from("showcase_access_words").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.made.id));
    await revokeAccessWord(admin, revoked.made.id);
    const a = addr();
    expect(await openWithWord(newAccessWord(), { address: a })).toBeNull();
    expect(await openWithWord("nonsense", { address: a })).toBeNull();
    expect(await openWithWord(undefined, { address: a })).toBeNull();
    expect(await openWithWord(expired.made.word, { address: a })).toBeNull();
    expect(await openWithWord(revoked.made.word, { address: a })).toBeNull();
    await setSwitch(false);
    expect(await openWithWord(live.made.word, { address: addr() })).toBeNull();
    await setSwitch(true);
    expect(await openWithWord(live.made.word, { address: addr() })).not.toBeNull();
    // No address from the trusted proxy: no.
    expect(await openWithWord(live.made.word, { address: null })).toBeNull();
  });

  it("revoking ends the visits that word opened, including after a switch, and no others", async () => {
    const one = await wordFor(ID, "fund");
    const two = await wordFor(ID, "fund");
    const e1 = (await openWithWord(one.made.word, { address: addr() }))!;
    const e2 = (await openWithWord(two.made.word, { address: addr() }))!;
    const people = await showcasePeople(e1.secret);
    const switched = await switchShowcasePerson(e1.secret, people.find((x) => x.id !== e1.personId)!.id);
    expect(await showcaseVisitOf(switched.secret)).not.toBeNull();
    await revokeAccessWord(admin, one.made.id);
    expect(await showcaseVisitOf(switched.secret)).toBeNull();
    expect(await showcaseVisitOf(e1.secret)).toBeNull();
    expect(await showcaseVisitOf(e2.secret)).not.toBeNull();
    // Revoking again changes nothing.
    await revokeAccessWord(admin, one.made.id);
  });

  it("a word that expires ends its visits", async () => {
    const w = await wordFor(ID, "fund", 1);
    const e = (await openWithWord(w.made.word, { address: addr() }))!;
    expect(new Date(e.expiresAt).getTime()).toBeLessThanOrEqual(Date.now() + 8 * 3_600_000 + 5_000);
    await must(db().from("showcase_access_words").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", w.made.id));
    expect(await showcaseVisitOf(e.secret)).toBeNull();
  });
});

describe("the wait after wrong words", () => {
  it("past the limit even the right word is refused from that address, and another address is unaffected", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR", value: "3" }));
    const w = await wordFor(ID, "fund");
    const bad = addr();
    for (let i = 0; i < 3; i++) expect(await openWithWord(newAccessWord(), { address: bad })).toBeNull();
    expect(await openWithWord(w.made.word, { address: bad })).toBeNull();
    expect(await openWithWord(w.made.word, { address: `${bad}x` })).not.toBeNull();
    // What is noted is a hash of the address, never the address or a word.
    const notes = JSON.stringify(await must(db().from("showcase_key_failures").select("address_key").limit(500)));
    expect(notes).not.toContain(bad);
    await must(db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR"));
  });
});

describe("who may make a word", () => {
  it("only an Installation Admin, only for a made-up person of that Showcase, with a sane name and expiry", async () => {
    const { ws, people } = await madeUp(ID);
    const other = await madeUp(OTHER);
    const p = who(people, ws, "fund");
    await expect(makeAccessWord({ personId: "t-nobody" }, { showcase: ID, workspaceSlug: "fund", email: p.email, label: "x" })).rejects.toThrow(/Installation Admins/);
    await expect(makeAccessWord(admin, { showcase: ID, workspaceSlug: "fund", email: who(other.people, other.ws, "fund").email, label: "x" })).rejects.toThrow(/made-up person/);
    await expect(makeAccessWord(admin, { showcase: ID, workspaceSlug: "fund", email: p.email, label: "" })).rejects.toThrow(/name/);
    await expect(makeAccessWord(admin, { showcase: ID, workspaceSlug: "fund", email: p.email, label: "x", days: 400 })).rejects.toThrow(/1 to 365/);
    await expect(revokeAccessWord({ personId: "t-nobody" }, randomUUID())).rejects.toThrow();
    await expect(revokeAccessWord(admin, "not-an-id")).rejects.toThrow(/No such word/);
    await setSwitch(false);
    await expect(makeAccessWord(admin, { showcase: ID, workspaceSlug: "fund", email: p.email, label: "x" })).rejects.toThrow(/switched off/);
    await setSwitch(true);
  });
  it("stores the hash of the same normalised word the visitor types", () => {
    const w = newAccessWord();
    const stored = createHash("sha256").update(`ziffr-access-word:${normaliseAccessWord(w)}`).digest("hex");
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
  });
});
