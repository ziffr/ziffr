// The Access Word against the real database (spec 0098 ticket 5, #2570; GLOSSARY: Access Word): a right word opens one Showcase as one
// made-up person, a wrong, expired or revoked word opens nothing and says nothing different, repeated wrong tries from one address
// are refused, and a visit of one Showcase reaches nothing of another.
import { SIGNED_IN } from "./test/db-fixtures";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { createPartner, createShowcase, deletePartner, deleteShowcase, showcaseIdForRunner } from "./showcase-service";
import { applyShowcase, resetShowcase, teardownShowcase, teardownSome } from "./showcase-runner";
import { showcasePeople, showcaseVisitOf, switchShowcasePerson } from "./showcase-visit";
import { listAccessWords, makeAccessWord, normaliseAccessWord, newAccessWord, openWithWord, revokeAccessWord } from "./showcase-word";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `a${randomUUID().slice(0, 8)}`;
const OTHER = `b${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}`, ...SIGNED_IN };
let saved: string | null = null;
let savedLimit: string | null = null;
const addr = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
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
  it("a right word still opens while the address waits, and wrong tries keep the wait", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR", value: "3" }));
    const w = await wordFor(ID, "fund");
    const bad = addr();
    for (let i = 0; i < 3; i++) expect(await openWithWord(newAccessWord(), { address: bad })).toBeNull();
    const key = createHash("sha256").update(`ziffr-access-word:address:${bad}`).digest("hex");
    expect((await db().rpc("showcase_key_blocked", { p_address_key: key, p_limit: 3 })).data).toBe(true);
    // A shared office address: the right word gets in, and being let in is not a wrong try.
    const before = (await must(db().from("showcase_key_failures").select("id").eq("address_key", key))) as unknown[];
    expect(await openWithWord(w.made.word, { address: bad })).not.toBeNull();
    expect(((await must(db().from("showcase_key_failures").select("id").eq("address_key", key))) as unknown[]).length).toBe(before.length);
    // A wrong try while waiting is noted again (the wait rises).
    expect(await openWithWord(newAccessWord(), { address: bad })).toBeNull();
    expect(((await must(db().from("showcase_key_failures").select("id").eq("address_key", key))) as unknown[]).length).toBe(before.length + 1);
    // What is noted is a hash of the address, never the address or a word.
    expect(JSON.stringify(await must(db().from("showcase_key_failures").select("address_key").limit(500)))).not.toContain(bad);
    await must(db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR"));
  });

  it("notes older than an hour go at once, and the table keeps a ceiling, oldest first", async () => {
    const old = `${"e".repeat(63)}1`;
    await must(db().from("showcase_key_failures").insert({ address_key: old, at: new Date(Date.now() - 2 * 3_600_000).toISOString() }));
    const rows = Array.from({ length: 130 }, (_, i) => ({ address_key: `${String(i).padStart(3, "0")}${"f".repeat(61)}` }));
    await must(db().from("showcase_key_failures").insert(rows));
    const fresh = `${"d".repeat(63)}2`;
    // A ceiling of 100 (the least it takes): the whole table, not one address, is bounded.
    const { error } = await db().rpc("showcase_key_wrong", { p_address_key: fresh, p_limit: 5, p_ceiling: 100 });
    expect(error).toBeNull();
    expect((await db().from("showcase_key_failures").select("id").eq("address_key", old)).data).toEqual([]);
    const { count } = await db().from("showcase_key_failures").select("id", { count: "exact", head: true });
    expect(count).toBeLessThanOrEqual(100);
    // The oldest rows went first: the newest of the 130 is still there, and so is the fresh note.
    expect((await db().from("showcase_key_failures").select("id").eq("address_key", `129${"f".repeat(61)}`)).data?.length).toBe(1);
    expect((await db().from("showcase_key_failures").select("id").eq("address_key", fresh)).data?.length).toBe(1);
    await db().from("showcase_key_failures").delete().or(`address_key.eq.${fresh},address_key.like.%${"f".repeat(61)}`);
  });
});

describe("how many visits a word and an address may start", () => {
  it("a word makes at most 20 sessions an hour, however many addresses; a switch is not counted", async () => {
    const w = await wordFor(ID, "fund");
    const opened: { secret: string; personId: string }[] = [];
    for (let i = 0; i < 20; i++) { const e = await openWithWord(w.made.word, { address: `198.51.100.${i + 1}` }); expect(e).not.toBeNull(); opened.push(e!); }
    expect(await openWithWord(w.made.word, { address: "198.51.100.200" })).toBeNull();
    // Switching person makes a new session of the same word; it is not a new visit.
    const people = await showcasePeople(opened[0].secret);
    await switchShowcasePerson(opened[0].secret, people.find((x) => x.id !== opened[0].personId)!.id);
    // After the hour the word works again.
    await must(db().from("showcase_visit_sessions").update({ created_at: new Date(Date.now() - 2 * 3_600_000).toISOString() }).eq("word_id", w.made.id));
    expect(await openWithWord(w.made.word, { address: "198.51.100.201" })).not.toBeNull();
  });

  it("one address makes at most 10 sessions an hour across words", async () => {
    const same = "192.0.2.77";
    for (let i = 0; i < 10; i++) {
      const w = await wordFor(ID, "fund");
      expect(await openWithWord(w.made.word, { address: same })).not.toBeNull();
      await revokeAccessWord(admin, w.made.id);
    }
    const last = await wordFor(ID, "fund");
    expect(await openWithWord(last.made.word, { address: same })).toBeNull();
    expect(await openWithWord(last.made.word, { address: "192.0.2.78" })).not.toBeNull();
    await revokeAccessWord(admin, last.made.id);
  });
});

describe("what is kept about a visitor and about the admin", () => {
  it("stores no address in the audit of a use, and erasing the admin who made a word keeps the word", async () => {
    const w = await wordFor(ID, "fund");
    const a = "203.0.113.99";
    expect(await openWithWord(w.made.word, { address: a })).not.toBeNull();
    const rows = (await must(db().from("installation_audit_events").select("kind, network_address, subject").eq("kind", "showcase.word_opened"))) as { network_address: string | null }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.network_address !== null)).toEqual([]);
    expect(JSON.stringify(await must(db().from("audit_events").select("*").eq("workspace_id", w.p.made_up_in)))).not.toContain(a);
    const { data: ref } = await db().from("person_references").select("treatment, erasing").eq("table_name", "showcase_access_words").eq("column_name", "made_by").single();
    expect(ref).toEqual({ treatment: "erased", erasing: "value" });
    // What erasing does for a 'value' column: empties it. The word stays and still opens.
    await must(db().from("showcase_access_words").update({ made_by: null }).eq("id", w.made.id));
    expect(await openWithWord(w.made.word, { address: "203.0.113.98" })).not.toBeNull();
    expect((await listAccessWords(admin, ID)).some((x) => x.id === w.made.id)).toBe(true);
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

describe("a word and a rebuild", () => {
  const row = async (id: string) => (await must(db().from("showcase_access_words").select("person_id, revoked_at").eq("id", id).maybeSingle())) as { person_id: string | null; revoked_at: string | null } | null;

  it("survives a reset, for the same made-up person, and opens nothing while the Showcase is down", async () => {
    const { p, made } = await wordFor(ID, "fund");
    await teardownSome(admin, ID, Number.POSITIVE_INFINITY);
    expect((await row(made.id))?.person_id).toBeNull();
    expect(await openWithWord(made.word, { address: addr() })).toBeNull();
    await applyShowcase(admin, ID, file, ctx);
    const after = (await row(made.id))!;
    expect(after.revoked_at).toBeNull();
    expect(after.person_id).not.toBe(p.id);
    const entry = await openWithWord(made.word, { address: addr() });
    expect(entry?.personId).toBe(after.person_id);
    expect((await must(db().from("profiles").select("email").eq("id", entry!.personId).single()) as { email: string }).email).toBe(p.email);
    await resetShowcase(admin, ID, file, ctx);
    expect(await openWithWord(made.word, { address: addr() })).not.toBeNull();
  }, 120_000);

  it("dies when its person is not there after the rebuild, and goes when the Showcase is removed", async () => {
    const gone = await wordFor(ID, "fund");
    const other = await wordFor(OTHER, "fund");
    await teardownSome(admin, ID, Number.POSITIVE_INFINITY);
    await must(db().from("showcase_access_words").update({ person_email: "nobody@example.invalid" }).eq("id", gone.made.id));
    await applyShowcase(admin, ID, file, ctx);
    expect((await row(gone.made.id))?.revoked_at).not.toBeNull();
    expect(await openWithWord(gone.made.word, { address: addr() })).toBeNull();
    await teardownShowcase(admin, OTHER);
    expect(await row(other.made.id)).toBeNull();
    await applyShowcase(admin, OTHER, file, ctx);
    expect(await openWithWord(other.made.word, { address: addr() })).toBeNull();
  }, 120_000);

  it("goes when the Showcase's record is deleted for good: a later Showcase of the same name does not get it back", async () => {
    const before = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_PARTNERS").maybeSingle()).data?.value as string | undefined) ?? null;
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_PARTNERS", value: "true" }));
    const partner = await createPartner(admin, { slug: `w${randomUUID().slice(0, 8)}`, name: "Word firm", adminPersonId: admin.personId });
    const builder = { personId: admin.personId, partnerId: partner.id };
    let id = "";
    try {
      await createShowcase(builder, "again");
      id = await showcaseIdForRunner(builder, "again");
      await applyShowcase(admin, id, file, ctx);
      const { made } = await wordFor(id, "fund");
      await teardownSome(admin, id, Number.POSITIVE_INFINITY);
      await deleteShowcase(builder, "again");
      expect(await row(made.id)).toBeNull();
      await createShowcase(builder, "again");
      expect(await showcaseIdForRunner(builder, "again")).toBe(id);
      await applyShowcase(admin, id, file, ctx);
      expect(await openWithWord(made.word, { address: addr() })).toBeNull();
    } finally {
      if (id) await teardownShowcase(admin, id).catch(() => undefined);
      await deleteShowcase(builder, "again").catch(() => undefined);
      await deletePartner(admin, partner.id).catch(() => undefined);
      if (before === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASE_PARTNERS");
      else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASE_PARTNERS", value: before });
    }
  }, 120_000);
});
