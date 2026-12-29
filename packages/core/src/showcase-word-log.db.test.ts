// Access Words over the API, revocation and the visit log against the real database (spec 0101 ticket 10; GLOSSARY: Access Word,
// Showcase Visit): every failing word (wrong, expired, revoked, of a suspended Partner, of a torn-down Showcase) gets the same answer in
// the same time, a revoked word ends a live visit on its next request, the visit log has no address and no browser string in any column,
// a Partner reaches only its own Showcases, and the proof-of-work lever works.
import { SIGNED_IN } from "./test/db-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase } from "./showcase-runner";
import { createPartner, createShowcase, deleteShowcase, showcaseIdForRunner, ShowcaseNotFound, suspendPartner, type ShowcaseServiceActor } from "./showcase-service";
import { uploadShowcase } from "./showcase-upload";
import { showcaseVisitOf, readVisitLog } from "./showcase-visit";
import { ANSWER_FLOOR_MS, openWithWord } from "./showcase-word";
import { listPartnerWords, makePartnerLink, makePartnerWord, partnerVisits, revokePartnerWord } from "./showcase-word-api";
import { checkWork, newWorkChallenge } from "./showcase-work";
import { createHash } from "node:crypto";
import { acceptBilling, cancelBillingOffer, declineBilling, offerBilling } from "./billing-owner";
import { optBackIn, optOutOfEmail } from "./email-opt-out";
import { addOrganisationAdmin, createOrganisation, leaveOrganisation, renameOrganisation } from "./organisations";
import { beginImport, createPlace, startWorkspaceImport } from "./workspace-import";
import { addStandardTheme, deleteTheme, saveTheme, setDefaultTheme } from "./workspace-themes";
import { setUsageDigest } from "./usage-digest";
import { disconnectSlack, startSlackInstall } from "./slack-connection";
import { startSlackLink, unlinkSlack } from "./slack-people";
import { disconnectTeams, startTeamsConnect } from "./teams-connection";
import { startTeamsLink, unlinkTeams } from "./teams-people";
import { setTelegramEnabled } from "./telegram-connection";
import { startTelegramLink, unlinkTelegram } from "./telegram-people";
import { connectWhatsApp, disconnectWhatsApp, setWhatsAppCap } from "./whatsapp-connection";
import { startWhatsAppLink, unlinkWhatsApp } from "./whatsapp-people";
import { resubmitWhatsAppTemplates, setWhatsAppMarketingAllowed } from "./whatsapp-templates";
import { useWork } from "./showcase-work";

const text = JSON.stringify({
  format: "ziffr.showcase/1", organisation: { name: "Log Org" },
  workspaces: [{ slug: "w1", name: "Workspace 1", metrics: [{ id: "sales", name: "Sales" }], people: [{ id: "boss", name: "The Boss", email: "boss@log-org.invalid", role: "owner" }, { id: "aide", name: "The Aide", email: "aide@log-org.invalid", role: "member" }] }],
});
const bundle = () => packBundle(new Map([["showcase.json", new TextEncoder().encode(text)]]), "json");
const expanded = checkShowcaseText(text, { readFile: () => undefined }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => { if (value === null) await db().from("installation_settings").delete().eq("name", name); else await must(db().from("installation_settings").upsert({ name, value })); };
const addr = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
const NAMES = ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API", "ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR", "ZIFFR_SHOWCASE_WORK_BITS", "ZIFFR_OFFERS"];
const saved: Record<string, string | null> = {};
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
let staff: { personId: string }, A: ShowcaseServiceActor, B: ShowcaseServiceActor, partnerA: string, idA: string, idB: string;
const people: string[] = [];
const person = async (n: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name: n, role: "", color: "#000" })); people.push(id); return id; };
const keyed = (a: ShowcaseServiceActor, scopes: string[], onlyShowcase: string | null = null): ShowcaseServiceActor => ({ ...a, viaKey: { scopes, onlyShowcase } });

beforeAll(async () => {
  for (const n of NAMES) saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API", "ZIFFR_OFFERS"]) await setting(n, "true");
  await setting("ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR", "100000");
  await setting("ZIFFR_SHOWCASE_WORK_BITS", null);
  staff = { personId: await person("Staff"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  const [ann, cy] = [await person("Ann"), await person("Cy")];
  const pa = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  const pb = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  partnerA = pa.id;
  A = { personId: ann, partnerId: pa.id };
  B = { personId: cy, partnerId: pb.id };
  await createShowcase(A, "log");
  await createShowcase(B, "log");
  await uploadShowcase(A, "log", bundle(), "application/json");
  await uploadShowcase(B, "log", bundle(), "application/json");
  idA = await showcaseIdForRunner(A, "log");
  idB = await showcaseIdForRunner(B, "log");
  await applyShowcase(staff, idA, expanded, ctx);
  await applyShowcase(staff, idB, expanded, ctx);
}, 180_000);
afterAll(async () => {
  for (const s of [idA, idB]) {
    if (!s) continue;
    await teardownShowcase(staff, s).catch(() => undefined);
    // Sessions, words, the visit log and the address counters of these two Showcases, so nothing outlives the test.
    await db().from("showcase_visit_sessions").delete().eq("showcase_id", s);
    await db().from("showcase_access_words").delete().eq("showcase_id", s);
    await db().from("showcase_visit_log").delete().eq("showcase_id", s);
  }
  for (const p of (await db().from("showcase_partners").select("id").like("slug", `%${tag}`)).data ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", people);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

const word = async (a: ShowcaseServiceActor, extra: Record<string, unknown> = {}) => makePartnerWord(keyed(a, ["showcase:words"]), "log", { person: "boss", label: "test", ...extra });

describe("a Partner's words", () => {
  it("makes several words with a label, a lookup tag and an expiry; lists them without the words; another Partner sees none of it", async () => {
    const one = await word(A, { label: "Prospect one", lookupTag: "crm:123", days: 3 });
    const two = await word(A, { label: "Prospect two" });
    expect(one.word).not.toBe(two.word);
    const list = await listPartnerWords(keyed(A, ["showcase:words"]), "log");
    expect(list.map((w) => w.label)).toEqual(expect.arrayContaining(["Prospect one", "Prospect two"]));
    expect(list.find((w) => w.id === one.id)?.lookupTag).toBe("crm:123");
    expect(JSON.stringify(list)).not.toContain(one.word.replace(/-/g, ""));
    expect((await listPartnerWords(keyed(B, ["showcase:words"]), "log")).some((w) => w.id === one.id)).toBe(false);
    await expect(revokePartnerWord(keyed(B, ["showcase:words"]), "log", one.id)).rejects.toThrow(ShowcaseNotFound);
    expect(await openWithWord(one.word, { address: addr() })).not.toBeNull();
    await expect(word(A, { label: "bad", lookupTag: "has space" })).rejects.toThrow();
    await expect(word(A, { person: "nobody" })).rejects.toThrow();
  });

  it("needs the scope and the Showcase of the key", async () => {
    await expect(makePartnerWord(keyed(A, ["showcase:read"]), "log", { person: "boss", label: "x" })).rejects.toThrow();
    await expect(partnerVisits(keyed(A, ["showcase:build"]), "log")).rejects.toThrow();
    await expect(makePartnerWord(keyed(A, ["showcase:words"], "other"), "log", { person: "boss", label: "x" })).rejects.toThrow(ShowcaseNotFound);
    await expect(makePartnerLink(keyed(A, ["showcase:words"]), "log", { person: "boss" })).rejects.toThrow();
  });

  it("makes a sign-in link of the Partner's own Showcase only", async () => {
    const link = await makePartnerLink(keyed(A, ["showcase:build"]), "log", { person: "aide" });
    expect(link.url).toMatch(/\/showcase\/enter\?t=/);
    await expect(makePartnerLink(keyed(A, ["showcase:build"]), "nope", { person: "aide" })).rejects.toThrow(ShowcaseNotFound);
  });
});

describe("failures and revocation", () => {
  it("wrong, expired, revoked, suspended and torn-down words all give null, none sooner than the floor", async () => {
    const wrong = "aaaa-bbbb-cccc-dddd-eeee";
    const expired = await word(A);
    await must(db().from("showcase_access_words").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.id));
    const revoked = await word(A);
    await revokePartnerWord(keyed(A, ["showcase:words"]), "log", revoked.id);
    const suspended = await word(B);
    await suspendPartner(staff, B.partnerId!, true);
    const torn = await word(A);
    // A word of a Showcase that is gone: its row is deleted with the Showcase, so a fresh hash stands for it.
    const gone = (await word(A, { label: "gone" })).word;
    await must(db().from("showcase_access_words").delete().eq("showcase_id", idA).eq("label", "gone"));
    const results: number[] = [];
    for (const w of [wrong, expired.word, revoked.word, suspended.word, gone]) {
      const t = Date.now();
      expect(await openWithWord(w, { address: addr() })).toBeNull();
      results.push(Date.now() - t);
    }
    for (const ms of results) expect(ms).toBeGreaterThanOrEqual(ANSWER_FLOOR_MS - 20);
    expect(Math.max(...results) - Math.min(...results)).toBeLessThan(400);
    await suspendPartner(staff, B.partnerId!, false);
    expect(await openWithWord(torn.word, { address: addr() })).not.toBeNull();
    expect(await openWithWord(suspended.word, { address: addr() })).not.toBeNull();
  });

  it("a revoked word ends a live visit on its next request, and a suspended Partner ends it too", async () => {
    const w = await word(A, { label: "live" });
    const entry = (await openWithWord(w.word, { address: addr() }))!;
    expect(await showcaseVisitOf(entry.secret)).not.toBeNull();
    await revokePartnerWord(keyed(A, ["showcase:words"]), "log", w.id);
    expect(await showcaseVisitOf(entry.secret)).toBeNull();
    const w2 = await word(A, { label: "live2" });
    const e2 = (await openWithWord(w2.word, { address: addr() }))!;
    await suspendPartner(staff, partnerA, true);
    expect(await showcaseVisitOf(e2.secret)).toBeNull();
    await suspendPartner(staff, partnerA, false);
  });
});

describe("the visit log", () => {
  it("notes a visit with its label and tag, counts a page, and holds no address and no browser string in any column", async () => {
    const w = await word(A, { label: "Logged", lookupTag: "deal-9" });
    const entry = (await openWithWord(w.word, { address: "203.0.113.77" }))!;
    const hash = createHash("sha256").update(entry.secret).digest("hex");
    await must(db().rpc("showcase_visit_touch", { p_session_hash: hash, p_area: "dashboards", p_device: "phone" }));
    await must(db().rpc("showcase_visit_touch", { p_session_hash: hash, p_area: "/secret/path?x=1", p_device: "toaster" }));
    const rows = await partnerVisits(keyed(A, ["showcase:words"]), "log");
    const mine = rows.find((r) => r.label === "Logged")!;
    expect(mine.lookupTag).toBe("deal-9");
    expect(mine.areas.dashboards).toBe(1);
    expect(mine.areas.other).toBe(1);
    expect(JSON.stringify(mine.areas)).not.toContain("secret");
    expect(["phone", "unknown"]).toContain(mine.device);
    // Every column of every row, as the database holds it.
    const raw = (await must(db().from("showcase_visit_log").select("*").eq("showcase_id", idA))) as Record<string, unknown>[];
    expect(raw.length).toBeGreaterThan(0);
    const columns = Object.keys(raw[0]);
    for (const c of columns) expect(c).not.toMatch(/ip|addr|agent|ua$|user/i);
    const all = JSON.stringify(raw);
    expect(all).not.toContain("203.0.113.77");
    expect(all).not.toContain(w.word.replace(/-/g, ""));
    expect(all).not.toContain(entry.secret);
    expect(all).not.toContain(hash);
    // Another Partner's Showcase has none of this.
    expect((await partnerVisits(keyed(B, ["showcase:words"]), "log")).some((r) => r.label === "Logged")).toBe(false);
  });

  it("keeps rows 90 days, purges older ones on the next visit, and deletes them with the Showcase", async () => {
    const old = await must(db().from("showcase_visit_log").insert({ showcase_id: idA, label: "ancient", started_as: "x", opened_at: new Date(Date.now() - 100 * 86_400_000).toISOString(), last_seen_at: new Date(Date.now() - 100 * 86_400_000).toISOString() }).select("visit_id"));
    expect(old).toBeTruthy();
    expect((await readVisitLog(idA)).some((r) => r.label === "ancient")).toBe(false);
    const w = await word(A, { label: "fresh" });
    await openWithWord(w.word, { address: addr() });
    expect(((await db().from("showcase_visit_log").select("label").eq("showcase_id", idA).eq("label", "ancient")).data ?? []).length).toBe(0);
    await teardownShowcase(staff, idB);
    await deleteShowcase(B, "log");
    expect(((await db().from("showcase_visit_log").select("visit_id").eq("showcase_id", idB)).data ?? []).length).toBe(0);
  });
});

describe("the proof-of-work lever", () => {
  it("is off by default; on, a word is tried only with a solved puzzle, and a wrong word still looks the same", async () => {
    const w = await word(A, { label: "work" });
    await setting("ZIFFR_SHOWCASE_WORK_BITS", "8");
    try {
      expect(await openWithWord(w.word, { address: addr() })).toBeNull();
      expect(await openWithWord(w.word, { address: addr(), work: { challenge: "forged", nonce: "1" } })).toBeNull();
      const challenge = newWorkChallenge();
      let n = 0;
      const zeros = (s: string) => { const d = createHash("sha256").update(s).digest(); let z = 0; for (const b of d) { if (b === 0) { z += 8; continue; } z += Math.clz32(b) - 24; break; } return z; };
      while (zeros(`${challenge}:${n.toString(36)}`) < 8) n++;
      expect(checkWork(challenge, n.toString(36), 8)).toBe(true);
      expect(checkWork(challenge, "zzzzzz", 8)).toBe(false);
      expect(await openWithWord(w.word, { address: addr(), work: { challenge, nonce: n.toString(36) } })).not.toBeNull();
    } finally {
      await setting("ZIFFR_SHOWCASE_WORK_BITS", null);
    }
  });
});

describe("a made-up visitor reaches no write that touches the outside", () => {
  it("every one of these refuses a made-up person before doing anything", async () => {
    const ws = (await must(db().from("workspaces").select("id").eq("showcase_id", idA))) as { id: string }[];
    const p = ((await must(db().from("profiles").select("id").in("made_up_in", ws.map((w) => w.id)).limit(1))) as { id: string }[])[0];
    const a = { personId: p.id, workspaceId: ws[0].id, role: "owner" } as never;
    const who = { personId: p.id };
    const calls: [string, () => Promise<unknown>][] = [
      ["offerBilling", () => offerBilling(a, p.id)], ["acceptBilling", () => acceptBilling(a)], ["declineBilling", () => declineBilling(a)], ["cancelBillingOffer", () => cancelBillingOffer(a)],
      ["optOutOfEmail", () => optOutOfEmail(a)], ["optBackIn", () => optBackIn(a)],
      ["createOrganisation", () => createOrganisation(who, "Mine")], ["addOrganisationAdmin", () => addOrganisationAdmin(a, p.id)], ["leaveOrganisation", () => leaveOrganisation(a)], ["renameOrganisation", () => renameOrganisation(who, "x", "New")],
      ["startWorkspaceImport", () => startWorkspaceImport(p.id, "x")], ["beginImport", () => beginImport(p.id, "j", "x")], ["createPlace", () => createPlace(p.id, {} as never)],
      ["saveTheme", () => saveTheme(a, 1, "n", {} as never, {} as never)], ["deleteTheme", () => deleteTheme(a, 1)], ["setDefaultTheme", () => setDefaultTheme(a, 1)], ["addStandardTheme", () => addStandardTheme(a, "x")],
      ["setUsageDigest", () => setUsageDigest(a, true)],
      ["startSlackInstall", () => startSlackInstall(a)], ["disconnectSlack", () => disconnectSlack(a)], ["startSlackLink", () => startSlackLink(a)], ["unlinkSlack", () => unlinkSlack(a)],
      ["startTeamsConnect", () => startTeamsConnect(a)], ["disconnectTeams", () => disconnectTeams(a)], ["startTeamsLink", () => startTeamsLink(a)], ["unlinkTeams", () => unlinkTeams(a)],
      ["setTelegramEnabled", () => setTelegramEnabled(a, true)], ["startTelegramLink", () => startTelegramLink(a)], ["unlinkTelegram", () => unlinkTelegram(a)],
      ["connectWhatsApp", () => connectWhatsApp(a, {} as never)], ["disconnectWhatsApp", () => disconnectWhatsApp(a)], ["setWhatsAppCap", () => setWhatsAppCap(a, 5)], ["startWhatsAppLink", () => startWhatsAppLink(a)], ["unlinkWhatsApp", () => unlinkWhatsApp(a)],
      ["resubmitWhatsAppTemplates", () => resubmitWhatsAppTemplates(a)], ["setWhatsAppMarketingAllowed", () => setWhatsAppMarketingAllowed(a, true)],
    ];
    for (const [name, call] of calls) await expect(call(), name).rejects.toThrow(/made-up person cannot/);
  });
});

describe("proof of work, single use", () => {
  it("counts a solved challenge once, fails closed without the secret, and refuses an @ in a lookup tag", async () => {
    const challenge = newWorkChallenge();
    expect(await useWork(challenge)).toBe(true);
    expect(await useWork(challenge)).toBe(false);
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      expect(newWorkChallenge()).toBe("");
      expect(checkWork(challenge, "a", 0)).toBe(false);
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
    }
    await expect(word(A, { label: "tag", lookupTag: "jane@acme.com" })).rejects.toThrow();
  });
});
