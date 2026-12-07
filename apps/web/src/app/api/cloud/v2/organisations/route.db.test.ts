// The Ziffr Cloud API v2 by Organisation over HTTP (spec 0086 step 2, ticket #1961): 404 without ZIFFR_CLOUD_KEY, 401 for an
// unsigned or wrongly signed call (a session cookie does not count), a signed read and write through the route handlers,
// 404 and nothing written for an Organisation the Installation does not hold, 400 for a bad body or query, and no Workspace content.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signCloudCall } from "@ziffr/core/cloud-api";
import { hostedInstallation, implicitOrganisationId, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { GET as list } from "./route";
import { GET as one } from "./[id]/route";
import { GET as readAccess, PUT as putAccess } from "./[id]/feature-access/route";
import { GET as reconcile } from "../feature-access/route";

const KEY = "d".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
// Hosted, so each Workspace has an Organisation of its own; the flag goes last, after the Workspaces and their Organisations.
let unhost: () => Promise<void>;
beforeEach(async () => { unhost = await hostedInstallation(); });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
  await unhost();
});
const signed = (method: string, path: string, body = "") =>
  new Request(`http://ziffr.test${path}`, { method, headers: { "ziffr-cloud-signature": signCloudCall({ method, path, body }, { ZIFFR_CLOUD_KEY: KEY }), "content-type": "application/json" }, body: method === "GET" ? undefined : body });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const noParams = { params: Promise.resolve({}) } as never;

describe("/api/cloud/v2/organisations", () => {
  it("is not there without the key and refuses unsigned, wrongly signed and cookie-only calls", async () => {
    const w = await workspace("Hosted customer"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    expect((await one(signed("GET", `/api/cloud/v2/organisations/${org}`), ctx(org))).status).toBe(404);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    expect((await one(new Request(`http://ziffr.test/api/cloud/v2/organisations/${org}`), ctx(org))).status).toBe(401);
    // A person's session is no key: the cookie of an Organisation Admin opens nothing here.
    expect((await one(new Request(`http://ziffr.test/api/cloud/v2/organisations/${org}`, { headers: { cookie: "sb-access-token=abc" } }), ctx(org))).status).toBe(401);
    const wrong = new Request(`http://ziffr.test/api/cloud/v2/organisations/${org}`, { headers: { "ziffr-cloud-signature": signCloudCall({ method: "GET", path: `/api/cloud/v2/organisations/${org}`, body: "" }, { ZIFFR_CLOUD_KEY: "e".repeat(40) }) } });
    expect((await one(wrong, ctx(org))).status).toBe(401);
  });

  it("reads one, lists, and says only exists false for an id this Installation does not hold", async () => {
    const w = await workspace("Hosted customer"); cleanups.push(w.cleanup);
    await w.metric(await w.person("owner"), { name: "Secret Metric Name" });
    const org = await organisationIdOf(w.id);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const read = await one(signed("GET", `/api/cloud/v2/organisations/${org}`), ctx(org));
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("no-store");
    const text = await read.text();
    expect(JSON.parse(text)).toMatchObject({ id: org, exists: true, workspaces: 1, workspace_ids: [w.id] });
    expect(text).not.toContain("Secret Metric Name");
    const none = randomUUID();
    expect(await (await one(signed("GET", `/api/cloud/v2/organisations/${none}`), ctx(none))).json()).toMatchObject({ id: none, exists: false });
    const page = await list(signed("GET", "/api/cloud/v2/organisations?limit=100"), noParams);
    expect(page.status).toBe(200);
    expect((await page.json()).items.map((i: { id: string }) => i.id)).toContain(org);
    for (const bad of ["?limit=0", "?limit=1000", "?after=nope", "?plan=x"]) {
      expect((await list(signed("GET", `/api/cloud/v2/organisations${bad}`), noParams)).status).toBe(400);
    }
  });

  it("stores the Catalogue version of a push and the four limit keys, reads them back, and still takes an old caller (spec 0087)", async () => {
    const w = await workspace("Hosted catalogue"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const path = `/api/cloud/v2/organisations/${org}/feature-access`;
    const limits = ["workspaces", "workspace_metrics", "metric_pool", "people"].map((key) => ({ key, value: 7, reason: "Catalogue", endsAt: null }));
    const put = await putAccess(signed("PUT", path, JSON.stringify({ size: null, catalogue: 12, overrides: limits })), ctx(org));
    expect(put.status).toBe(200);
    const read = await (await readAccess(signed("GET", path), ctx(org))).json();
    expect(read).toMatchObject({ set: true, catalogue: 12 });
    expect(read.overrides.map((o: { key: string }) => o.key).sort()).toEqual(["metric_pool", "people", "workspace_metrics", "workspaces"]);
    const all = await (await reconcile(signed("GET", "/api/cloud/v2/feature-access?limit=100"), noParams)).json();
    expect(all.items.find((i: { organisation: string }) => i.organisation === org)).toMatchObject({ catalogue: 12 });
    // A caller that sends no version still works; the version is then not given. A bad version and an unknown key are 400 and change nothing.
    expect((await putAccess(signed("PUT", path, JSON.stringify({ size: null, overrides: [] })), ctx(org))).status).toBe(200);
    expect(await (await readAccess(signed("GET", `${path}?again=1`), ctx(org))).json()).toMatchObject({ catalogue: null, overrides: [] });
    for (const bad of [{ catalogue: 0 }, { catalogue: 1.5 }, { catalogue: "3" }, { catalogue: 2_000_000_000 }]) {
      expect((await putAccess(signed("PUT", path, JSON.stringify({ size: null, overrides: [], ...bad })), ctx(org))).status).toBe(400);
    }
    expect((await putAccess(signed("PUT", path, JSON.stringify({ size: null, catalogue: 3, overrides: [{ key: "seats", value: 1, reason: "x", endsAt: null }] })), ctx(org))).status).toBe(400);
    expect(await (await readAccess(signed("GET", `${path}?again=2`), ctx(org))).json()).toMatchObject({ catalogue: null });
  });

  it("sets, reads and reconciles an Organisation's Feature Access, and writes nothing for an unknown one", async () => {
    const w = await workspace("Hosted customer"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const path = `/api/cloud/v2/organisations/${org}/feature-access`;
    expect(await (await readAccess(signed("GET", path), ctx(org))).json()).toEqual({ organisation: org, set: false, size: null, overrides: [], catalogue: null, paidPlan: false });
    const body = JSON.stringify({ size: null, overrides: [{ key: "release_lists", value: true, reason: "Pilot", endsAt: null }] });
    const put = await putAccess(signed("PUT", path, body), ctx(org));
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ organisation: org, set: true, overrides: [{ key: "release_lists", value: true }] });
    const all = await reconcile(signed("GET", "/api/cloud/v2/feature-access?limit=99"), noParams);
    expect((await all.json()).items.find((i: { organisation: string }) => i.organisation === org)).toBeTruthy();
    // Unknown Organisation: 404 and nothing written. Bad body, unknown fields, markup and a bad key: 400.
    const none = randomUUID();
    expect((await putAccess(signed("PUT", `/api/cloud/v2/organisations/${none}/feature-access`, body), ctx(none))).status).toBe(404);
    expect((await putAccess(signed("PUT", `/api/cloud/v2/organisations/not-an-id/feature-access`, body), ctx("not-an-id"))).status).toBe(404);
    expect((await readAccess(signed("GET", `/api/cloud/v2/organisations/${none}/feature-access`), ctx(none))).status).toBe(404);
    for (const bad of ["not json", JSON.stringify({ size: null }), JSON.stringify({ size: "<b>", overrides: [] }), JSON.stringify({ size: null, overrides: [], account: "x" }), JSON.stringify({ size: null, overrides: [{ key: "nope", value: true, reason: "x", endsAt: null }] })]) {
      expect((await putAccess(signed("PUT", path, bad), ctx(org))).status).toBe(400);
    }
    expect((await reconcile(signed("GET", "/api/cloud/v2/feature-access?after=nope"), noParams)).status).toBe(400);
  });

  it("answers 409 with a fixed message for the implicit Organisation and writes nothing", async () => {
    const imp = await implicitOrganisationId();
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const path = `/api/cloud/v2/organisations/${imp}/feature-access`;
    const res = await putAccess(signed("PUT", path, JSON.stringify({ size: null, overrides: [] })), ctx(imp));
    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).toContain("This Organisation cannot hold a plan.");
    // Nothing was written: the Organisation still reads as never set.
    expect((await (await readAccess(signed("GET", path), ctx(imp))).json()).status).toBeUndefined();
  });
});
