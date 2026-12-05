// The Ziffr Cloud API's pool route over HTTP (spec 0086 step 3, ticket #1962): 404 without ZIFFR_CLOUD_KEY, 401 for an unsigned,
// wrongly signed or cookie-only call, 404 for an Organisation the Installation does not hold, 409 for the implicit one, 400 for a bad
// body, a signed set and read, and numbers only in every answer.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signCloudCall } from "@ziffr/core/cloud-api";
import { getCloudOrganisationPool } from "@ziffr/core/organisation-pool";
import { hostedInstallation, implicitOrganisationId, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { GET, PUT } from "./route";

const KEY = "d".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
let unhost: () => Promise<void>;
beforeEach(async () => { unhost = await hostedInstallation(); });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
  await unhost();
});
const signed = (method: string, path: string, body = "", key = KEY) =>
  new Request(`http://ziffr.test${path}`, { method, headers: { "ziffr-cloud-signature": signCloudCall({ method, path, body }, { ZIFFR_CLOUD_KEY: key }), "content-type": "application/json" }, body: method === "GET" ? undefined : body });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const path = (id: string) => `/api/cloud/v2/organisations/${id}/pool`;

describe("/api/cloud/v2/organisations/{id}/pool", () => {
  it("is not there without the key and refuses unsigned, wrongly signed and cookie-only calls", async () => {
    const w = await workspace("Pool customer"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    expect((await GET(signed("GET", path(org)), ctx(org))).status).toBe(404);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    expect((await GET(new Request(`http://ziffr.test${path(org)}`), ctx(org))).status).toBe(401);
    expect((await PUT(new Request(`http://ziffr.test${path(org)}`, { method: "PUT", headers: { cookie: "sb-access-token=abc" }, body: '{"metrics":5}' }), ctx(org))).status).toBe(401);
    expect((await PUT(signed("PUT", path(org), '{"metrics":5}', "e".repeat(40)), ctx(org))).status).toBe(401);
    expect((await getCloudOrganisationPool({ keyId: "test" } as never, org)).set).toBe(false);
  });

  it("sets, reads and lowers a pool, numbers only", async () => {
    const w = await workspace("Pool customer"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    await w.metric(owner, { name: "Secret Metric Name" });
    const org = await organisationIdOf(w.id);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    expect(await (await GET(signed("GET", path(org)), ctx(org))).json()).toEqual({ organisation: org, set: false, metrics: null, used: null });
    const put = await PUT(signed("PUT", path(org), '{"metrics":10}'), ctx(org));
    expect(put.status).toBe(200);
    expect(put.headers.get("cache-control")).toBe("no-store");
    const text = await put.text();
    expect(JSON.parse(text)).toEqual({ organisation: org, set: true, metrics: 10, used: 1 });
    expect(text).not.toContain("Secret Metric Name");
    expect(await (await PUT(signed("PUT", path(org), '{"metrics":0}'), ctx(org))).json()).toEqual({ organisation: org, set: true, metrics: 0, used: 1 });
    // -1 is no limit (spec 0087): the pool is taken away.
    expect(await (await PUT(signed("PUT", path(org), '{"metrics":-1}'), ctx(org))).json()).toEqual({ organisation: org, set: false, metrics: null, used: null });
  });

  it("answers 404 for an Organisation not held, 409 for the implicit one, and 400 for a bad body, writing nothing", async () => {
    const w = await workspace("Pool customer"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const none = randomUUID();
    expect((await GET(signed("GET", path(none)), ctx(none))).status).toBe(404);
    expect((await PUT(signed("PUT", path(none), '{"metrics":5}'), ctx(none))).status).toBe(404);
    expect((await PUT(signed("PUT", path("not-a-uuid"), '{"metrics":5}'), ctx("not-a-uuid"))).status).toBe(404);
    const implicit = await implicitOrganisationId();
    const refused = await PUT(signed("PUT", path(implicit), '{"metrics":5}'), ctx(implicit));
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.message).toBe("This Organisation cannot hold a pool.");
    for (const body of ['{"metrics":-2}', '{"metrics":1.5}', '{"metrics":1e10}', '{"metrics":"5"}', '{"metrics":1000001}', '{"metrics":5,"extra":1}', "{}", "[]", "nope"]) {
      expect((await PUT(signed("PUT", path(org), body), ctx(org))).status).toBe(400);
    }
    expect((await PUT(signed("PUT", path(org), `{"metrics":5,"pad":"${"x".repeat(5000)}"}`), ctx(org))).status).toBe(413);
    expect((await getCloudOrganisationPool({ keyId: "test" } as never, org)).set).toBe(false);
  });
});
