import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { handleLead } from "../src/lead-route.ts";
import { startSession } from "../src/limits.ts";

const T = 1_800_000_000_000;
const who = { session: "sess", ipGroup: "g", ipHash: "h" };
const deps = { resolver: async () => true, consent: { id: "c1", text: "Ziffr may email me." } } as unknown as Parameters<typeof handleLead>[4];
const form = (extra: object = {}) => ({ email: "a@acme-example.com", purpose: "stay_in_touch", consent: true, consentTextId: "c1", ...extra });

function setup(offered: boolean) {
  const db = openDb(":memory:");
  startSession(db, "sess", "h", T);
  if (offered) db.prepare("UPDATE sessions SET stay_offered = 1 WHERE id = 'sess'").run();
  return db;
}
const count = (db: ReturnType<typeof openDb>) => (db.prepare("SELECT COUNT(*) AS n FROM leads").get() as { n: number }).n;

describe("stay_in_touch needs an offer made by the server in this session", () => {
  it("refuses a forged request with the generic error and stores nothing", async () => {
    const db = setup(false);
    const r = await handleLead(db, who, form(), T, deps);
    expect(r).toEqual({ status: 400, body: { ok: false, error: "bad_body" } });
    expect(count(db)).toBe(0);
  });
  it("refuses another session's offer", async () => {
    const db = setup(true);
    startSession(db, "other", "h", T);
    const r = await handleLead(db, { ...who, session: "other" }, form(), T, deps);
    expect(r.body).toEqual({ ok: false, error: "bad_body" });
  });
  it("passes in the normal flow", async () => {
    const db = setup(true);
    const r = await handleLead(db, who, form(), T, deps);
    expect(r.status).toBe(200);
    expect(count(db)).toBe(1);
  });
  it("leaves the follow-up form alone", async () => {
    const db = setup(false);
    const r = await handleLead(db, who, { email: "a@acme-example.com", purpose: "followup", note: "call me" }, T, deps);
    expect(r.status).toBe(200);
  });
});
