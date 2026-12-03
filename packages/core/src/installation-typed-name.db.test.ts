// The typed-name check against the real database (spec 0084 Security 7): a wrong name is refused and recorded without
// the name, ten refusals an hour stop that Installation Admin, and a person who is none gets nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { TYPED_NAME_REFUSALS_PER_HOUR, TYPED_NAME_REFUSED_KIND, typedNameMatches } from "./installation-typed-name";
import { installationAdmin } from "./test/db-fixtures";

let admin: Awaited<ReturnType<typeof installationAdmin>>;
beforeAll(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); });
afterAll(async () => { await db().from("installation_audit_events").delete().eq("actor_id", admin.actor.personId); await admin.cleanup(); });

describe("typedNameMatches", () => {
  it("is refused for a person who is no Installation Admin", async () => {
    await expect(typedNameMatches({ personId: "t-nobody" }, "Acme", "Acme", "workspace")).rejects.toBeInstanceOf(Forbidden);
  });

  it("accepts the name, refuses another and keeps no name in the audit, then stops after ten refusals", async () => {
    expect(await typedNameMatches(admin.actor, "Acme Ltd", " Acme Ltd ", "workspace")).toBe(true);
    for (let i = 0; i < TYPED_NAME_REFUSALS_PER_HOUR; i++) expect(await typedNameMatches(admin.actor, "Acme Ltd", `secret guess ${i}`, "workspace")).toBe(false);
    const { data } = await db().from("installation_audit_events").select("kind, subject").eq("actor_id", admin.actor.personId).eq("kind", TYPED_NAME_REFUSED_KIND);
    expect(data).toHaveLength(TYPED_NAME_REFUSALS_PER_HOUR);
    expect(JSON.stringify(data)).not.toContain("guess");
    await expect(typedNameMatches(admin.actor, "Acme Ltd", "Acme Ltd", "workspace")).rejects.toThrow(/Too many names refused/);
  });
});
