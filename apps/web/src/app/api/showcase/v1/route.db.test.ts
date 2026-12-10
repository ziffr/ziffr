// The Showcase service's read routes called with real requests against the local database (spec 0101, ticket 5; GLOSSARY:
// Showcase Key): the HTTP layer a Partner's program sees. A key that is wrong, revoked or expired gets one and the same 401; a
// good key reads its own Partner's Showcases and no other's; an oversized body is cut off at the route, before any check.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { makeShowcaseKey, revokeShowcaseKey } from "@ziffr/core/showcase-keys";
import { createPartner, createShowcase } from "@ziffr/core/showcase-service";
import { GET as statusRoute } from "./status/route";
import { GET as listRoute } from "./showcases/route";
import { GET as getShowcase } from "./showcases/[name]/route";
import { POST as checkRoute } from "./check/route";

// The routes take (request, context); these have no context.
const getStatus = (r: Request) => statusRoute(r, undefined);
const listShowcases = (r: Request) => listRoute(r, undefined);
const check = (r: Request) => checkRoute(r, undefined);

const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const setting = async (name: string, value: string | null) => {
  if (value === null) await db().from("installation_settings").delete().eq("name", name);
  else await must(db().from("installation_settings").upsert({ name, value }));
};
const person = async (name: string) => { const id = `t-${randomUUID()}`; await must(db().from("profiles").insert({ id, name, role: "", color: "#000" })); return id; };
const URL_ = "http://ziffr.test/api/showcase/v1/";
const get = (path: string, secret?: string) => new Request(URL_ + path, { headers: secret ? { authorization: `Bearer ${secret}`, "x-forwarded-for": "198.51.100.9" } : { "x-forwarded-for": "198.51.100.9" } });
const tag = randomUUID().replace(/-/g, "").slice(0, 6);
const made: string[] = [];
const saved: Record<string, string | null> = {};
let staff: string, ann: string, cy: string;
let A: { id: string }, B: { id: string };
let good: { id: string; secret: string };

beforeAll(async () => {
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API", "ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "ZIFFR_PROXY_HOPS"]) {
    saved[n] = ((await db().from("installation_settings").select("value").eq("name", n).maybeSingle()).data?.value as string | undefined) ?? null;
  }
  for (const n of ["ZIFFR_SHOWCASES", "ZIFFR_SHOWCASE_PARTNERS", "ZIFFR_SHOWCASE_API"]) await setting(n, "true");
  await setting("ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR", "1000");
  process.env.ZIFFR_PROXY_HOPS = "1";
  staff = await person("Staff");
  await must(db().from("installation_admins").insert({ person_id: staff }));
  ann = await person("Ann"); cy = await person("Cy");
  made.push(staff, ann, cy);
  A = await createPartner({ personId: staff }, { slug: `a${tag}`, name: "Firm A", adminPersonId: ann });
  B = await createPartner({ personId: staff }, { slug: `b${tag}`, name: "Firm B", adminPersonId: cy });
  await createShowcase({ personId: ann, partnerId: A.id }, "fund");
  await createShowcase({ personId: cy, partnerId: B.id }, "secret-of-b");
  good = await makeShowcaseKey({ personId: ann, partnerId: A.id }, { name: "good" });
});
afterAll(async () => {
  await db().from("showcase_keys").delete().in("person_id", made);
  await db().from("showcase_key_failures").delete().gte("id", 0);
  const { data: ps } = await db().from("showcase_partners").select("id").like("slug", `%${tag}`);
  for (const p of ps ?? []) await db().from("showcases").delete().eq("partner_id", p.id);
  await db().from("showcase_partners").delete().like("slug", `%${tag}`);
  await db().from("installation_admins").delete().eq("person_id", staff);
  await db().from("profiles").delete().in("id", made);
  for (const [n, v] of Object.entries(saved)) await setting(n, v);
});

describe("the read routes", () => {
  it("answer a good key with its own Partner's Showcases only", async () => {
    const res = await listShowcases(get("showcases", good.secret));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.showcases.map((s: { name: string }) => s.name)).toEqual(["fund"]);
    expect(JSON.stringify(body)).not.toContain("secret-of-b");
    expect((await getStatus(get("status", good.secret))).status).toBe(200);
  });

  it("answer another Partner's Showcase and a missing one with the same 404", async () => {
    const ctx = (name: string) => ({ params: Promise.resolve({ name }) });
    const other = await getShowcase(get("showcases/secret-of-b", good.secret), ctx("secret-of-b"));
    const none = await getShowcase(get("showcases/nothing-here", good.secret), ctx("nothing-here"));
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual(await none.json());
  });

  it("answer a wrong, a missing, a revoked and an expired key with one and the same 401", async () => {
    const revoked = await makeShowcaseKey({ personId: ann, partnerId: A.id }, { name: "revoked" });
    await revokeShowcaseKey({ personId: ann, partnerId: A.id }, revoked.id);
    const expired = await makeShowcaseKey({ personId: ann, partnerId: A.id }, { name: "expired" });
    await must(db().from("showcase_keys").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.id));
    const answers: string[] = [];
    for (const secret of [undefined, "zsk_000000000000_" + "x".repeat(43), revoked.secret, expired.secret]) {
      const res = await getStatus(get("status", secret));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
      answers.push(await res.text());
    }
    expect(new Set(answers).size).toBe(1);
  });

  it("cut an oversized body off at the route, declared or streamed, and still check a small one", async () => {
    const headers = { authorization: `Bearer ${good.secret}`, "content-type": "application/json", "x-forwarded-for": "198.51.100.9" };
    const declared = await check(new Request(URL_ + "check", { method: "POST", headers: { ...headers, "content-length": String(SHOWCASE_BODY_BYTES + 1) }, body: "{}" }));
    expect(declared.status).toBe(400);
    expect((await declared.json()).error.code).toBe("body_too_big");
    const chunk = new Uint8Array(1_000_000);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({ pull(c) { if (sent++ < 8) c.enqueue(chunk); else c.close(); } });
    const streamed = await check(new Request(URL_ + "check", { method: "POST", headers, body: stream, duplex: "half" } as RequestInit));
    expect(streamed.status).toBe(400);
    const small = await check(new Request(URL_ + "check", { method: "POST", headers, body: JSON.stringify({ files: { "showcase.json": "{ nope" } }) }));
    expect(small.status).toBe(422);
  });
});
