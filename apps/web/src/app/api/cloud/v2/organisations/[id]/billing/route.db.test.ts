// The Billing Owner route over HTTP (spec 0114a, ticket #3033): 404 without ZIFFR_CLOUD_KEY, 401 for an unsigned, wrongly signed, cookie-only or
// replayed call, 404 with one answer for an Organisation Ziffr Cloud may not hold a Plan for, and one address and no other member in the answer.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signCloudCall } from "@ziffr/core/cloud-api";
import { adminSetup } from "@ziffr/core/test/organisation-admin-fixtures";
import { hostedInstallation, implicitOrganisationId } from "@ziffr/core/test/db-fixtures";
import { GET } from "./route";

const KEY = "d".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
let unhost: () => Promise<void>;
beforeEach(async () => { unhost = await hostedInstallation(); });
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); await unhost(); });
const signed = (path: string, key = KEY) =>
  new Request(`http://ziffr.test${path}`, { method: "GET", headers: { "ziffr-cloud-signature": signCloudCall({ method: "GET", path }, { ZIFFR_CLOUD_KEY: key }) } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const path = (id: string) => `/api/cloud/v2/organisations/${id}/billing`;

describe("/api/cloud/v2/organisations/{id}/billing", () => {
  it("is not there without the key and refuses unsigned, wrongly signed, cookie-only and replayed calls", async () => {
    const s = await adminSetup({ setting: false, feature: false, hosted: false }); cleanups.push(s.cleanup);
    delete process.env.ZIFFR_CLOUD_KEY;
    expect((await GET(signed(path(s.organisation)), ctx(s.organisation))).status).toBe(404);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    expect((await GET(new Request(`http://ziffr.test${path(s.organisation)}`), ctx(s.organisation))).status).toBe(401);
    expect((await GET(new Request(`http://ziffr.test${path(s.organisation)}`, { headers: { cookie: "sb-access-token=abc" } }), ctx(s.organisation))).status).toBe(401);
    expect((await GET(signed(path(s.organisation), "e".repeat(40)), ctx(s.organisation))).status).toBe(401);
    const once = signed(path(s.organisation));
    expect((await GET(once.clone(), ctx(s.organisation))).status).toBe(200);
    expect((await GET(once.clone(), ctx(s.organisation))).status).toBe(401);
  });

  it("answers one address, never cached, and 404 alike for unknown, malformed and implicit", async () => {
    const s = await adminSetup({ setting: false, feature: false, hosted: false }); cleanups.push(s.cleanup);
    process.env.ZIFFR_CLOUD_KEY = KEY;
    const ok = await GET(signed(path(s.organisation)), ctx(s.organisation));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const body = await ok.json();
    // Nobody is named: only the ids and at most one address each, nothing about any other member.
    expect(Object.keys(body).sort()).toEqual(["billingOwner", "effective", "organisation"]);
    expect(body).toMatchObject({ organisation: s.organisation, billingOwner: null });
    expect(JSON.stringify(body)).not.toContain(s.member ?? "never");
    const bodies: string[] = [];
    for (const id of [randomUUID(), "not-a-uuid", await implicitOrganisationId()]) {
      const r = await GET(signed(path(id)), ctx(id));
      expect(r.status).toBe(404);
      bodies.push(await r.text());
    }
    expect(new Set(bodies).size).toBe(1);
  });
});
