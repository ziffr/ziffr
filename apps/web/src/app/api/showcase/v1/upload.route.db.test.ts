// The Showcase service's write routes called with real requests against the local database (spec 0101, ticket 6 part A;
// GLOSSARY: Showcase File, Showcase Key): a key without the build scope may not upload, the body is cut off at the route before
// anything reads it, the digest must match, the same files twice answer `unchanged`, a second job is a 409, and an error says
// which limit and carries no path or database text.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { makeShowcaseKey } from "@ziffr/core/showcase-keys";
import { showcasePartners } from "@ziffr/core/test/showcase-fixtures";
import { PUT, DELETE as deleteShowcase, GET } from "./showcases/[name]/route";
import { POST as createRoute, GET as listRoute } from "./showcases/route";
import { POST as apply } from "./showcases/[name]/apply/route";
import { GET as getJob, DELETE as cancelJob } from "./jobs/[id]/route";

const URL_ = "http://ziffr.test/api/showcase/v1/";
const ctx = (name: string) => ({ params: Promise.resolve({ name }) });
const pack = (text: string) => JSON.stringify({ files: { "showcase.json": text } });
const file = (n: number) => pack(JSON.stringify({ format: "ziffr.showcase/1", organisation: { name: "Tiny" }, workspaces: Array.from({ length: n }, (_, i) => ({ slug: `w${i + 1}`, name: `W ${i + 1}`, metrics: [{ id: "sales", name: "Sales" }] })) }));
const req = (method: string, path: string, secret?: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}) =>
  new Request(URL_ + path, { method, body: init.body, headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.9", ...(secret ? { authorization: `Bearer ${secret}` } : {}), ...(init.headers ?? {}) } });
let fx: Awaited<ReturnType<typeof showcasePartners>>;
let build: { secret: string };
let read: { secret: string };
let firstJob = "";
const hops = process.env.ZIFFR_PROXY_HOPS;

beforeAll(async () => {
  process.env.ZIFFR_PROXY_HOPS = "1";
  fx = await showcasePartners();
  build = await makeShowcaseKey(fx.A.admin, { name: "build", scopes: ["showcase:read", "showcase:build"] });
  read = await makeShowcaseKey(fx.A.admin, { name: "read", scopes: ["showcase:read"] });
});
afterAll(async () => {
  await fx.cleanup();
  if (hops === undefined) delete process.env.ZIFFR_PROXY_HOPS; else process.env.ZIFFR_PROXY_HOPS = hops;
});

describe("POST /showcases", () => {
  const make = (secret: string | undefined, body: string) => createRoute(req("POST", "showcases", secret, { body }), undefined);
  it("makes a Showcase for the key's Partner (201), lists it, and refuses a name that is taken, a bad name, a read-only key and no key", async () => {
    const made = await make(build.secret, JSON.stringify({ name: "brand-new" }));
    expect(made.status).toBe(201);
    expect((await made.json()).showcase).toMatchObject({ name: "brand-new", state: "new" });
    const list = await (await listRoute(req("GET", "showcases", read.secret), undefined)).json();
    expect(JSON.stringify(list)).toContain("brand-new");
    expect((await make(build.secret, JSON.stringify({ name: "brand-new" }))).status).toBe(409);
    expect((await make(build.secret, JSON.stringify({ name: "Bad Name" }))).status).toBe(400);
    expect((await make(build.secret, "not json")).status).toBe(400);
    expect((await make(build.secret, JSON.stringify({ name: 5 }))).status).toBe(400);
    expect((await make(read.secret, JSON.stringify({ name: "by-reader" }))).status).toBe(403);
    expect((await make(undefined, JSON.stringify({ name: "no-key" }))).status).toBe(401);
    // The name is the Partner's own: another Partner's key may use "secret-of-b" for itself, and A's list never shows B's.
    expect(JSON.stringify(list)).not.toContain("secret-of-b");
  });

  it("refuses past the Partner's quota in plain words, and a key limited to one Showcase", async () => {
    await fx.setQuota("max_showcases", 1);
    const over = await make(build.secret, JSON.stringify({ name: "one-too-many" }));
    expect(over.status).toBe(403);
    expect(JSON.stringify(await over.json())).toMatch(/may have 1 Showcases/);
    await fx.setQuota("max_showcases", 20);
    const one = await makeShowcaseKey(fx.A.admin, { name: "one", scopes: ["showcase:read", "showcase:build"], showcase: "fund" });
    const limited = await make(one.secret, JSON.stringify({ name: "from-limited" }));
    expect(limited.status).toBe(403);
    expect(JSON.stringify(await limited.json())).toMatch(/limited to one Showcase/);
  });

  it("does not let another Partner's key use or see the name", async () => {
    const bKey = await makeShowcaseKey(fx.B.admin, { name: "b2", scopes: ["showcase:read", "showcase:build"] });
    const same = await make(bKey.secret, JSON.stringify({ name: "brand-new" }));
    expect(same.status).toBe(201);
    expect(JSON.stringify(await (await listRoute(req("GET", "showcases", build.secret), undefined)).json())).not.toContain("secret-of-b");
  });
});

describe("PUT /showcases/{name}", () => {
  it("answers one 401 without a good key and 403 for a key that may only read, and stores nothing", async () => {
    const none = await PUT(req("PUT", "showcases/fund", undefined, { body: file(1) }), ctx("fund"));
    const wrong = await PUT(req("PUT", "showcases/fund", "zsk_000000000000_" + "x".repeat(43), { body: file(1) }), ctx("fund"));
    expect(none.status).toBe(401);
    expect(await none.text()).toBe(await wrong.text());
    expect((await PUT(req("PUT", "showcases/fund", read.secret, { body: file(1) }), ctx("fund"))).status).toBe(403);
    expect(await fx.storedFiles()).toBe(0);
  });

  it("stores a file (201), answers `unchanged` for the same files (200) and checks the digest", async () => {
    const body = file(2);
    const first = await PUT(req("PUT", "showcases/fund", build.secret, { body }), ctx("fund"));
    expect(first.status).toBe(201);
    const { digest, status } = await first.json();
    expect(status).toBe("stored");
    const again = await PUT(req("PUT", "showcases/fund", build.secret, { body, headers: { "x-showcase-digest": digest } }), ctx("fund"));
    expect(again.status).toBe(200);
    expect((await again.json()).status).toBe("unchanged");
    const wrong = await PUT(req("PUT", "showcases/fund", build.secret, { body: file(3), headers: { "x-showcase-digest": digest } }), ctx("fund"));
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).error.message).toMatch(/does not match/);
    const garbled = await PUT(req("PUT", "showcases/fund", build.secret, { body: file(2), headers: { "x-showcase-digest": "nonsense" } }), ctx("fund"));
    expect(garbled.status).toBe(400);
  });

  it("answers 422 with the check's sentences for a file with mistakes", async () => {
    const bad = pack("{}");
    const res = await PUT(req("PUT", "showcases/fund", build.secret, { body: bad }), ctx("fund"));
    expect(res.status).toBe(422);
    expect((await res.json()).ok).toBe(false);
  });

  it("cuts an oversized body off before any check, and answers another Partner's Showcase with the same 404", async () => {
    const big = await PUT(req("PUT", "showcases/fund", build.secret, { body: "{}", headers: { "content-length": String(SHOWCASE_BODY_BYTES + 1) } }), ctx("fund"));
    expect(big.status).toBe(400);
    // A body streamed with no content-length is cut off at the cap as well.
    const chunk = new Uint8Array(1024 * 1024).fill(32);
    let sent = 0;
    const stream = new ReadableStream({ pull(c) { if (sent > SHOWCASE_BODY_BYTES) { c.close(); return; } sent += chunk.length; c.enqueue(chunk); } });
    const streamed = await PUT(new Request(URL_ + "showcases/fund", { method: "PUT", body: stream, headers: { authorization: `Bearer ${build.secret}`, "content-type": "application/json", "x-forwarded-for": "198.51.100.9" }, duplex: "half" } as RequestInit), ctx("fund"));
    expect(streamed.status).toBe(400);
    expect((await streamed.json()).error.code).toBe("body_too_big");
    const other = await PUT(req("PUT", "showcases/secret-of-b", build.secret, { body: file(1) }), ctx("secret-of-b"));
    const none = await PUT(req("PUT", "showcases/nothing", build.secret, { body: file(1) }), ctx("nothing"));
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual(await none.json());
  });

  it("names the limit when a file is over a quota", async () => {
    await fx.setQuota("max_workspaces_per_showcase", 1);
    const res = await PUT(req("PUT", "showcases/fund", build.secret, { body: file(4) }), ctx("fund"));
    expect(res.status).toBe(403);
    const text = JSON.stringify(await res.json());
    expect(text).toMatch(/may have 1 Workspaces; this file makes 4/);
    expect(text).not.toMatch(/postgres|supabase|\/Users|at \w+ \(/i);
    await fx.setQuota("max_workspaces_per_showcase", 50);
  });
});

describe("jobs", () => {
  it("queues an apply (202), answers a second with 409, shows progress and cancels", async () => {
    const first = await apply(req("POST", "showcases/fund/apply", build.secret), ctx("fund"));
    expect(first.status).toBe(202);
    const job = (await first.json()).job;
    firstJob = job.id;
    expect(job).toMatchObject({ kind: "apply", state: "queued", progress: { done: 0 } });
    const second = await apply(req("POST", "showcases/fund/apply", build.secret), ctx("fund"));
    expect(second.status).toBe(409);
    const shown = await getJob(req("GET", `jobs/${job.id}`, read.secret), { params: Promise.resolve({ id: job.id }) });
    expect((await shown.json()).job.id).toBe(job.id);
    expect((await cancelJob(req("DELETE", `jobs/${job.id}`, read.secret), { params: Promise.resolve({ id: job.id }) })).status).toBe(403);
    const cancelled = await cancelJob(req("DELETE", `jobs/${job.id}`, build.secret), { params: Promise.resolve({ id: job.id }) });
    expect((await cancelled.json()).job.state).toBe("cancelled");
    const status = await GET(req("GET", "showcases/fund", read.secret), ctx("fund"));
    expect((await status.json()).job.state).toBe("cancelled");
  });

  it("answers another Partner's job id with the same 404 as a missing one", async () => {
    const mine = firstJob;
    const bKey = await makeShowcaseKey(fx.B.admin, { name: "b", scopes: ["showcase:read"] });
    const other = await getJob(req("GET", `jobs/${mine}`, bKey.secret), { params: Promise.resolve({ id: mine }) });
    const none = await getJob(req("GET", "jobs/x", bKey.secret), { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000000" }) });
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual(await none.json());
  });

  it("queues the teardown that deletes a Showcase on DELETE", async () => {
    const res = await deleteShowcase(req("DELETE", "showcases/fund", build.secret), ctx("fund"));
    expect(res.status).toBe(202);
    expect((await res.json()).job.kind).toBe("delete");
  });

  it("is a bare 404 when the API is off", async () => {
    await fx.setApi(false);
    expect((await apply(req("POST", "showcases/fund/apply", build.secret), ctx("fund"))).status).toBe(404);
    await fx.setApi(true);
  });
});
