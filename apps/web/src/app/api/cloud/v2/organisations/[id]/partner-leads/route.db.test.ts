// The partner-leads route over HTTP: signed calls only, a date and a yes or no per lead (a name is refused), a list above 4 KB,
// replaced as a whole.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signCloudCall } from "@ziffr/core/cloud-api";
import { db } from "@ziffr/core/db";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { PUT } from "./route";

const KEY = "d".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
let unhost: () => Promise<void>;
beforeEach(async () => { unhost = await hostedInstallation(); process.env.ZIFFR_CLOUD_KEY = KEY; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0)) await c();
  await unhost();
});
const put = (org: string, body: string, key = KEY) => {
  const path = `/api/cloud/v2/organisations/${org}/partner-leads`;
  return PUT(new Request(`http://ziffr.test${path}`, { method: "PUT", headers: { "ziffr-cloud-signature": signCloudCall({ method: "PUT", path, body }, { ZIFFR_CLOUD_KEY: key }) }, body }), { params: Promise.resolve({ id: org }) });
};
const held = async (org: string) => (await db().from("organisation_partner_leads").select("leads").eq("organisation_id", org).maybeSingle().throwOnError()).data?.leads;

describe("PUT /api/cloud/v2/organisations/{id}/partner-leads", () => {
  it("stores a long list, replaces it and takes it away", async () => {
    const w = await workspace("Partner"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    const leads = Array.from({ length: 300 }, () => ({ signedUpOn: "2027-01-02", paying: false }));
    expect(await (await put(org, JSON.stringify({ leads }))).json()).toEqual({ organisation: org, count: 300 });
    await put(org, JSON.stringify({ leads: [{ signedUpOn: "2027-01-03", paying: true }] }));
    expect(await held(org)).toEqual([{ signedUpOn: "2027-01-03", paying: true }]);
    await put(org, '{"leads":[]}');
    expect(await held(org)).toBeUndefined();
  });

  it("refuses a wrong key, a name, a bad date, too many and an unknown Organisation", async () => {
    const w = await workspace("Partner"); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    expect((await put(org, '{"leads":[]}', "e".repeat(40))).status).toBe(401);
    expect((await put(org, '{"leads":[{"signedUpOn":"2027-01-02","paying":true,"name":"Acme"}]}')).status).toBe(400);
    expect((await put(org, '{"leads":[{"signedUpOn":"2027-02-30","paying":true}]}')).status).toBe(400);
    expect((await put(org, JSON.stringify({ leads: Array(1001).fill({ signedUpOn: "2027-01-02", paying: true }) }))).status).toBe(400);
    expect((await put(org, " ".repeat(70_000))).status).toBe(413);
    const none = randomUUID();
    expect((await put(none, '{"leads":[]}')).status).toBe(404);
    expect(await held(org)).toBeUndefined();
  });
});
