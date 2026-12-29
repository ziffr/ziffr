// The License on this Installation against the real database (spec 0087 ticket 3; GLOSSARY: License, Installation ID): install and
// audit, refusal for anyone but an Installation Admin, a stable Installation ID, replay and reuse of a number, and a refusal that
// leaves the stored License as it was. The signing key is the test key, swapped in for the empty production list.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TEST_KEYS, signTestLicense } from "./test-support/license-test-key";

vi.mock("./license-keys", () => ({ LICENSE_KEYS: TEST_KEYS, REVOKED_KIDS: [] }));

import { db } from "./db";
import { installationId, installLicense, licenseInputs, licenseStatus, operatorLicenseLive } from "./license";
import { SIGNED_IN } from "./test/db-fixtures";

const admin = { personId: `t-${randomUUID()}`, ...SIGNED_IN };
const outsider = { personId: `t-${randomUUID()}` };
let saved: Record<string, unknown> | null = null;
let id = "";
const nowS = () => Math.floor(Date.now() / 1000);
const DAY = 86_400;
const make = (serial: number, jti: string = randomUUID(), over: Partial<Parameters<typeof signTestLicense>[0]> = {}) =>
  signTestLicense({ installationId: id, iat: nowS() - 60, exp: nowS() + 30 * DAY, serial, jti, grants: [{ key: "release_lists", value: true, entry: "bundle-test@1" }], ...over });
const stored = async () => (await db().from("installation_license").select("*").maybeSingle().throwOnError()).data as Record<string, unknown> | null;
const events = async (kind: string) => ((await db().from("installation_audit_events").select("kind, subject, actor_id").eq("kind", kind).order("id", { ascending: false }).limit(5).throwOnError()).data ?? []) as { kind: string; subject: string | null; actor_id: string }[];

beforeAll(async () => {
  for (const p of [admin, outsider]) await db().from("profiles").insert({ id: p.personId, name: "License Test", role: "", color: "#000", email: `${p.personId}@example.test` }).throwOnError();
  await db().from("installation_admins").insert({ person_id: admin.personId }).throwOnError();
  saved = await stored();
  await db().from("installation_license").delete().eq("singleton", true).throwOnError();
  id = await installationId();
});
afterAll(async () => {
  await db().from("installation_license").delete().eq("singleton", true);
  if (saved) await db().from("installation_license").insert(saved).throwOnError();
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().in("id", [admin.personId, outsider.personId]);
});

describe("the Installation ID", () => {
  it("is one stable UUID across calls and concurrent reads", async () => {
    const all = await Promise.all(Array.from({ length: 8 }, () => installationId()));
    expect(new Set(all).size).toBe(1);
    expect(all[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect((await db().from("installation_identity").select("id").throwOnError()).data).toHaveLength(1);
  });
});

describe("installing a License", () => {
  it("is for Installation Admins only, and a refusal for anyone else changes nothing", async () => {
    await expect(installLicense(outsider, make(1))).rejects.toThrow();
    await expect(licenseStatus(outsider)).rejects.toThrow();
    expect(await stored()).toBeNull();
  });

  it("installs a valid file, writes the audit line without the file's text, and reads it back", async () => {
    const jti = randomUUID();
    const text = make(5, jti);
    const r = await installLicense(admin, text);
    expect(r).toEqual({ ok: true, outcome: "installed", serial: 5 });
    const [line] = await events("license.installed");
    expect(line.actor_id).toBe(admin.personId);
    expect(line.subject).toContain(`jti=${jti}`);
    expect(JSON.stringify(await events("license.installed"))).not.toContain(text.split(".")[2]);
    const s = await licenseStatus(admin);
    expect(s).toMatchObject({ installationId: id, state: "live", serial: 5, kind: "installation", unreadable: false });
    expect(s.grants).toEqual([{ key: "release_lists", value: true, entry: "bundle-test@1", fromNewerZiffr: false }]);
    expect((await licenseInputs("release_lists")).license?.value).toBe(true);
    expect(await operatorLicenseLive()).toBe(false);
  });

  it("does nothing for the same file again, and refuses the same number with another id", async () => {
    const row = (await stored())!;
    const same = await installLicense(admin, make(5, String(row.jti)));
    expect(same).toMatchObject({ ok: true, outcome: "unchanged" });
    const other = await installLicense(admin, make(5));
    expect(other).toMatchObject({ ok: false, code: "number_reused" });
    expect(await stored()).toEqual(row);
  });

  it("refuses a lower number and a file for another Installation, keeps what was stored, and audits the code with no file text", async () => {
    const row = (await stored())!;
    const old = make(4);
    expect(await installLicense(admin, old)).toMatchObject({ ok: false, code: "older_number" });
    expect(await installLicense(admin, make(9, undefined, { installationId: randomUUID() }))).toMatchObject({ ok: false, code: "wrong_installation" });
    expect(await installLicense(admin, "garbage")).toMatchObject({ ok: false, code: "bad_shape" });
    expect(await stored()).toEqual(row);
    const lines = await events("license.refused");
    expect(lines[0].subject).toContain("code=bad_shape");
    expect(lines.some((l) => l.subject?.includes("code=older_number") && l.subject.includes("serial=4"))).toBe(true);
    expect(JSON.stringify(lines)).not.toContain(old.split(".")[2]);
    expect((await licenseStatus(admin)).lastRefusal?.code).toBe("bad_shape");
  });

  it("renews with a higher number and audits it", async () => {
    expect(await installLicense(admin, make(6))).toEqual({ ok: true, outcome: "renewed", serial: 6 });
    expect((await events("license.renewed"))[0].subject).toContain("serial=6");
    expect((await stored())!.serial).toBe(6);
  });

  it("does not trust stored numbers: a License whose text was changed in the database counts as none", async () => {
    const row = (await stored())!;
    await db().from("installation_license").update({ jws: `${String(row.jws).slice(0, -4)}AAAA` }).eq("singleton", true).throwOnError();
    expect((await licenseInputs("release_lists")).license).toBeNull();
    const s = await licenseStatus(admin);
    expect(s).toMatchObject({ state: "none", unreadable: true });
    await db().from("installation_license").update({ jws: row.jws }).eq("singleton", true).throwOnError();
    expect((await licenseInputs("release_lists")).license?.value).toBe(true);
  });

  it("refuses a License that ended more than 14 days ago", async () => {
    expect(await installLicense(admin, make(7, undefined, { iat: nowS() - 90 * DAY, exp: nowS() - 20 * DAY }))).toMatchObject({ ok: false, code: "expired" });
    expect((await stored())!.serial).toBe(6);
  });
});
