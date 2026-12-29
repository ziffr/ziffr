// The read side of the Showcase service's admin API against the real database (spec 0101, ticket 5; GLOSSARY: Showcase Key):
// what a Showcase Key reads, as the actor `showcaseKeyActor` makes: the Partner's own Showcases and no other Partner's (the same
// "No such Showcase" for another's and for none), a key limited to one Showcase, the read scope, the per-key limit counted in the
// database, the API switch, and the check and explanation of a bundle sent in the request (mistakes in plain words, bad and
// oversized input refused, no stack, path or database message in any answer).
import { SIGNED_IN } from "./test/db-fixtures";
import { readdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packBundle } from "@ziffr/showcase";
import { db } from "./db";
import {
  SHOWCASE_BODY_BYTES, admitShowcaseKeyCall, checkShowcaseBundle, explainShowcaseBundle, getShowcaseWithQuota, listShowcasesWithQuota,
  showcaseServiceStatus, showcaseVocabulary,
} from "./showcase-api";
import { authenticateShowcaseKey, makeShowcaseKey, revokeShowcaseKey, showcaseKeyActor } from "./showcase-keys";
import { IMPLICIT_PARTNER_SLUG, ShowcaseNotFound, addPartnerPerson, createPartner, createShowcase, type ShowcaseServiceActor } from "./showcase-service";
import { showcaseApiIsOn } from "./showcase-switch";
import { repoFile } from "./test/repo-file";

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };
const made: string[] = [];
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const saved: Record<string, string | null> = {};
let staff: { personId: string };
let ann: string, cy: string;
let A: { id: string; slug: string }, B: { id: string };
let actorA: ShowcaseServiceActor; // a full key of A's Admin
const as = (personId: string, partnerId: string | null): ShowcaseServiceActor => ({ personId, partnerId });
const ADDR = (n: number) => `198.51.100.${n}`;
const encoder = new TextEncoder();
const fundDir = new URL("docs/guides/examples/showcases/fund/", repoFile("pnpm-workspace.yaml"));
const fundText = readFileSync(new URL("showcase.json", fundDir), "utf8");
/** The neutral example folder as the files a bundle holds. */
const fundFiles = () => ({
  "showcase.json": encoder.encode(fundText),
  ...Object.fromEntries(readdirSync(new URL("logo/", fundDir)).map((n) => [`logo/${n}`, new Uint8Array(readFileSync(new URL(`logo/${n}`, fundDir)))])),
});
const jsonBundle = (files: Record<string, string>) => encoder.encode(JSON.stringify({ files }));
const keyActor = async (partner: { id: string }, who: string, input: { scopes?: string[]; showcase?: string } = {}, address = ADDR(1)) => {
  const k = await makeShowcaseKey(as(who, partner.id), { name: "t", ...input });
  const auth = await authenticateShowcaseKey(k.secret, { address });
  if (!auth) throw new Error("the key did not work");
  return { actor: showcaseKeyActor(auth), auth, key: k };
};

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API", "ZIFFR_SHOWCASE_READS_PER_MINUTE", "ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR"]) {
    saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  }
  await setting("ZIFFR_SHOWCASES", "true");
  await setting("ZIFFR_SHOWCASE_PARTNERS", "true");
  await setting("ZIFFR_SHOWCASE_API", "true");
  await setting("ZIFFR_SHOWCASE_READS_PER_MINUTE", null);
  await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", null);
  staff = { personId: await person("Staff admin"), ...SIGNED_IN };
  await must(db().from("installation_admins").insert({ person_id: staff.personId }));
  [ann, cy] = await Promise.all(["Ann", "Cy"].map(person));
  made.push(staff.personId, ann, cy);
  A = await createPartner(staff, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner(staff, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await createShowcase(as(ann, A.id), "fund");
  await createShowcase(as(ann, A.id), "other");
  await createShowcase(as(cy, B.id), "fund");
  await createShowcase(as(cy, B.id), "secret-of-b");
  actorA = (await keyActor(A, ann)).actor;
});
afterAll(async () => {
  await db().from("showcase_keys").delete().in("person_id", made);
  await db().from("showcase_key_failures").delete().gte("id", 0);
  for (const slug of [`%${tag}`, IMPLICIT_PARTNER_SLUG]) {
    const { data: ps } = await db().from("showcase_partners").select("id").like("slug", slug);
    for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  }
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("showcase_partners").delete().eq("slug", IMPLICIT_PARTNER_SLUG);
  await db().from("installation_admins").delete().eq("person_id", staff.personId);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("the API switch", () => {
  it("is off unless Showcases and the API are both on", async () => {
    expect(await showcaseApiIsOn()).toBe(true);
    await setting("ZIFFR_SHOWCASE_API", null);
    expect(await showcaseApiIsOn()).toBe(false);
    await setting("ZIFFR_SHOWCASE_API", "true");
    await setting("ZIFFR_SHOWCASES", "false");
    expect(await showcaseApiIsOn()).toBe(false);
    await setting("ZIFFR_SHOWCASES", "true");
    expect(await showcaseApiIsOn()).toBe(true);
  });
});

describe("reading Showcases with a key", () => {
  it("lists only the Partner's own Showcases, with the quota", async () => {
    const r = await listShowcasesWithQuota(actorA);
    expect(r.showcases.map((s) => s.name)).toEqual(["fund", "other"]);
    expect(r.quota.used).toBe(2);
    expect(JSON.stringify(r)).not.toContain("secret-of-b");
  });

  it("gives another Partner's Showcase and a missing one the very same answer", async () => {
    const other = await getShowcaseWithQuota(actorA, "secret-of-b").catch((e) => e);
    const none = await getShowcaseWithQuota(actorA, "nothing-here").catch((e) => e);
    expect(other).toBeInstanceOf(ShowcaseNotFound);
    expect(none).toBeInstanceOf(ShowcaseNotFound);
    expect(other.message).toBe(none.message);
    // The same name in two Partners is each Partner's own.
    expect((await getShowcaseWithQuota(actorA, "fund")).showcase.name).toBe("fund");
  });

  it("refuses names that are not names, without building a query from them", async () => {
    for (const bad of ["", "Fund", "a b", "fund'--", "fund,name.eq.x", "../fund", "a".repeat(80), "fund%", undefined, null, 5, {}, ["fund"]]) {
      await expect(getShowcaseWithQuota(actorA, bad as string)).rejects.toBeInstanceOf(ShowcaseNotFound);
    }
  });

  it("shows a key limited to one Showcase that one only", async () => {
    const { actor } = await keyActor(A, ann, { showcase: "fund" });
    expect((await listShowcasesWithQuota(actor)).showcases.map((s) => s.name)).toEqual(["fund"]);
    await expect(getShowcaseWithQuota(actor, "other")).rejects.toBeInstanceOf(ShowcaseNotFound);
    expect((await getShowcaseWithQuota(actor, "fund")).showcase.name).toBe("fund");
  });

  it("needs the read scope for every read", async () => {
    const { actor } = await keyActor(A, ann, { scopes: ["showcase:build"] });
    for (const call of [() => showcaseVocabulary(actor), () => showcaseServiceStatus(actor), () => listShowcasesWithQuota(actor), () => getShowcaseWithQuota(actor, "fund"), () => checkShowcaseBundle(actor, new Uint8Array(0))]) {
      await expect(call()).rejects.toThrow(/may not do this/);
    }
  });

  it("stops at once for a revoked key, and a key reads nothing as another Partner's person", async () => {
    const mine = await keyActor(A, ann);
    await revokeShowcaseKey(as(ann, A.id), mine.key.id);
    expect(await authenticateShowcaseKey(mine.key.secret, { address: ADDR(2) })).toBeNull();
    // B's key sees B's Showcases and none of A's.
    const b = await keyActor(B, cy);
    const names = (await listShowcasesWithQuota(b.actor)).showcases.map((s) => s.name);
    expect(names).toEqual(["fund", "secret-of-b"]);
    await expect(getShowcaseWithQuota(b.actor, "other")).rejects.toBeInstanceOf(ShowcaseNotFound);
  });

  it("answers the vocabulary and the status", async () => {
    const v = await showcaseVocabulary(actorA);
    expect(v.format).toEqual(["ziffr.showcase/1"]);
    expect(v.shapes).toContain("steady-growth");
    const s = await showcaseServiceStatus(actorA);
    expect(s.formats).toEqual(["ziffr.showcase/1"]);
    expect(s.runnerVersion).toBeGreaterThan(0);
    expect(s.partner.slug).toBe(A.slug);
    expect(s.quota.max).toBeGreaterThan(0);
  });
});

describe("the limit per key", () => {
  it("lets through the limit and then says how long to wait, per key, in the database", async () => {
    await setting("ZIFFR_SHOWCASE_READS_PER_MINUTE", "3");
    try {
      const one = await keyActor(A, ann);
      const two = await keyActor(A, ann);
      for (let i = 0; i < 3; i++) expect(await admitShowcaseKeyCall(one.auth)).toEqual({ ok: true });
      const refused = await admitShowcaseKeyCall(one.auth);
      expect(refused.ok).toBe(false);
      if (!refused.ok) { expect(refused.retryAfter).toBeGreaterThanOrEqual(1); expect(refused.retryAfter).toBeLessThanOrEqual(60); }
      // Another key is not held up by it, and the refused call was not counted.
      expect(await admitShowcaseKeyCall(two.auth)).toEqual({ ok: true });
      const { count } = await db().from("showcase_key_calls").select("id", { count: "exact", head: true }).eq("key_id", one.key.id);
      expect(count).toBe(3);
    } finally {
      await setting("ZIFFR_SHOWCASE_READS_PER_MINUTE", null);
    }
  });

  it("fails closed when it cannot ask", async () => {
    expect((await admitShowcaseKeyCall({ keyId: "not-a-uuid" })).ok).toBe(false);
  });

  it("keeps no address, path or body: a key id and a time", async () => {
    const { data } = await db().from("showcase_key_calls").select("*").limit(1);
    expect(Object.keys(data?.[0] ?? { id: 1, key_id: 1, at: 1 }).sort()).toEqual(["at", "id", "key_id"]);
  });
});

describe("check and explain", () => {
  it("passes the neutral example, as a zip and as JSON, and reads it back in sentences", async () => {
    const zipped = await checkShowcaseBundle(actorA, packBundle(fundFiles(), "zip"), "application/zip");
    expect(zipped).toMatchObject({ ok: true, errors: [], mistakes: [] });
    const json = await explainShowcaseBundle(actorA, packBundle(fundFiles(), "json"), "application/json");
    expect(json.ok).toBe(true);
    expect(json.summary?.join(" ")).toMatch(/Workspace/);
  });

  it("returns every mistake at once with path, sentence and fix", async () => {
    const bad = jsonBundle({ "showcase.json": JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "X" }, workspaces: [{ slug: "a", name: "A", metrics: [{ name: "m", period: "decade" }] }] }) });
    const r = await checkShowcaseBundle(actorA, bad, "application/json");
    expect(r.ok).toBe(false);
    expect(r.mistakes.length).toBeGreaterThan(0);
    for (const m of r.mistakes) { expect(typeof m.message).toBe("string"); expect(m.fix).toBeTruthy(); }
  });

  it("names a bundle with no showcase.json, text that is not JSON and a body that is not a bundle", async () => {
    const none = await checkShowcaseBundle(actorA, jsonBundle({ "readme.txt": "hi" }), "application/json");
    expect(none.errors[0].code).toBe("no_showcase_json");
    const notJson = await checkShowcaseBundle(actorA, jsonBundle({ "showcase.json": "{ nope" }), "application/json");
    expect(notJson.ok).toBe(false);
    expect(notJson.mistakes[0].message).toMatch(/not valid JSON/);
    const garbage = await checkShowcaseBundle(actorA, encoder.encode("PK\u0003\u0004 definitely not a zip"), "application/zip");
    expect(garbage.ok).toBe(false);
    expect(garbage.errors.length).toBeGreaterThan(0);
    const wrongType = await checkShowcaseBundle(actorA, new Uint8Array(0), "text/html");
    expect(wrongType.errors[0].code).toBe("content_type");
  });

  it("refuses unsafe paths, an oversized body and too deep JSON, in words", async () => {
    for (const path of ["../showcase.json", "/etc/passwd", "C:\\x.json", "a\\b.json"]) {
      const r = await checkShowcaseBundle(actorA, jsonBundle({ [path]: "{}", "showcase.json": "{}" }), "application/json");
      expect(r.ok).toBe(false);
    }
    const big = await checkShowcaseBundle(actorA, new Uint8Array(SHOWCASE_BODY_BYTES + 1), "application/zip");
    expect(big.errors[0].code).toBe("body_too_big");
    const deep = await checkShowcaseBundle(actorA, jsonBundle({ "showcase.json": "[".repeat(5000) }), "application/json");
    expect(deep.ok).toBe(false);
  });

  it("carries no stack, no server path and no database word in any refusal", async () => {
    const answers = await Promise.all([
      checkShowcaseBundle(actorA, jsonBundle({ "showcase.json": "{ nope" }), "application/json"),
      checkShowcaseBundle(actorA, encoder.encode("PK\u0003\u0004zzzz"), "application/zip"),
      checkShowcaseBundle(actorA, jsonBundle({ "../x": "{}" }), "application/json"),
      checkShowcaseBundle(actorA, new Uint8Array(SHOWCASE_BODY_BYTES + 1)),
    ]);
    const text = JSON.stringify(answers);
    for (const word of ["node_modules", "/Users/", "/home/", "supabase", "postgres", "    at ", "SELECT ", "ECONN"]) expect(text).not.toContain(word);
  });

  it("stores nothing", async () => {
    const before = (await db().from("showcases").select("id", { count: "exact", head: true })).count;
    await checkShowcaseBundle(actorA, fundBundleOnly(), "application/json");
    expect((await db().from("showcases").select("id", { count: "exact", head: true })).count).toBe(before);
  });
});

function fundBundleOnly() { return jsonBundle({ "showcase.json": fundText }); }

// A Builder of A who joins later is also a Partner member: the read actor is the same whether the key is an Admin's or a Builder's.
describe("a Builder's key", () => {
  it("reads the Partner's Showcases as an Admin's key does", async () => {
    const ben = await person("Ben");
    made.push(ben);
    await addPartnerPerson(as(ann, A.id), ben, "builder");
    const { actor } = await keyActor(A, ben);
    expect((await listShowcasesWithQuota(actor)).showcases.map((s) => s.name)).toEqual(["fund", "other"]);
  });
});
