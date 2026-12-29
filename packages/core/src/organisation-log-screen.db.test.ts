// The Organisation Log screen's read against the real database (GLOSSARY: Organisation Log; spec 0114, ticket #2919): the gate, paging,
// the filter and the search (also with wildcard characters), the erased person's wording and the words of each kind.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { organisationLog } from "./organisation-log-screen";
import { ORGANISATION_LOG_KINDS, writeOrganisationLog } from "./organisation-log";
import { wordOrganisationLogLine } from "./organisation-log-words";
import { blockPerson } from "./organisation-block";
import { adminSetup } from "./test/organisation-admin-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async (on: Parameters<typeof adminSetup>[0] = {}) => { const s = await adminSetup(on); cleanups.push(s.cleanup); return s; };

describe("organisationLog", () => {
  it("shows who, what, to whom and where in words, and nothing else", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben@example.org" });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Person blocked", actorId: s.owner, subjectPersonId: ben, workspaceId: s.w.id, details: { workspaces: 2, note: true, secret: "Revenue 1000" } });
    const log = await organisationLog({ personId: s.owner, organisationId: s.organisation });
    expect(log.total).toBe(1);
    const e = log.entries[0]!;
    expect(e.subjectEmail).toBe("ben@example.org");
    expect(e.text).toContain("blocked");
    expect(e.text).toContain("2 Workspaces");
    expect(JSON.stringify(log)).not.toContain("Revenue 1000");
    expect(log.kinds).toEqual(ORGANISATION_LOG_KINDS);
  });

  it("is for an Organisation Admin of that Organisation only", async () => {
    const s = await setup();
    const owner2 = await s.w.person("owner");
    await expect(organisationLog({ personId: owner2, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
    const other = await setup({ hosted: false });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Admin added", actorId: s.owner, subjectPersonId: owner2 });
    const theirs = await organisationLog({ personId: other.owner, organisationId: other.organisation });
    expect(theirs.total).toBe(0);
    await expect(organisationLog({ personId: other.owner, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
  });

  it("is refused while the screens are off", async () => {
    const s = await setup({ feature: false });
    await expect(organisationLog({ personId: s.owner, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
  });

  it("pages in a stable newest-first order without gaps or repeats", async () => {
    const s = await setup();
    for (let i = 0; i < 30; i++) await writeOrganisationLog({ organisationId: s.organisation, kind: "Admin added", actorId: s.owner, subjectPersonId: s.owner });
    const one = await organisationLog({ personId: s.owner, organisationId: s.organisation }, { page: 1 });
    const two = await organisationLog({ personId: s.owner, organisationId: s.organisation }, { page: 2 });
    expect(one.total).toBe(30);
    expect(one.entries).toHaveLength(25);
    expect(two.entries).toHaveLength(5);
    const ids = [...one.entries, ...two.entries].map((e) => e.id);
    expect(new Set(ids).size).toBe(30);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    const junk = await organisationLog({ personId: s.owner, organisationId: s.organisation }, { page: -4 });
    expect(junk.page).toBe(1);
  });

  it("filters by a known kind and ignores an unknown one", async () => {
    const s = await setup();
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Admin added", actorId: s.owner, subjectPersonId: s.owner });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Person unblocked", actorId: s.owner, subjectPersonId: s.owner });
    const me = { personId: s.owner, organisationId: s.organisation };
    expect((await organisationLog(me, { kind: "Person unblocked" })).total).toBe(1);
    expect((await organisationLog(me, { kind: "x' or 1=1" })).total).toBe(2);
  });

  it("searches by person name or address, and a wildcard character matches only itself", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben.ortiz@example.org" });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Person blocked", actorId: s.owner, subjectPersonId: ben });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Admin added", actorId: s.owner, subjectPersonId: s.owner });
    const me = { personId: s.owner, organisationId: s.organisation };
    expect((await organisationLog(me, { person: "ben.ortiz" })).entries.map((e) => e.kind)).toEqual(["Person blocked"]);
    for (const wild of ["%", "_", "*", "\\", "b_n"]) expect((await organisationLog(me, { person: wild })).total).toBe(0);
    expect((await organisationLog(me, { person: "zzz-nobody" })).total).toBe(0);
  });

  it("never counts or shows a person outside the Organisation, and never calls the search too broad because of them", async () => {
    const s = await setup();
    const tag = `same${Date.now()}`;
    const inside = `t2944-${tag}-in`;
    const outside = Array.from({ length: 201 }, (_, i) => `t2944-${tag}-out-${i}`);
    await db().from("profiles").insert([inside, ...outside].map((id) => ({ id, name: `${tag} Pat`, role: "", color: "#000", email: null }))).throwOnError();
    cleanups.push(async () => { await db().from("profiles").delete().in("id", [inside, ...outside]); });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Person blocked", actorId: s.owner, subjectPersonId: inside });
    const me = { personId: s.owner, organisationId: s.organisation };
    const found = await organisationLog(me, { person: tag });
    expect(found.total).toBe(1);
    expect(found.entries[0]!.subject).toBe(`${tag} Pat`);
    expect(found.tooBroad).toBe(false);
    // A name nobody here has answers the same whether or not others on the Installation have it.
    const nobody = await organisationLog(me, { person: `${tag}-zzz` });
    expect({ total: nobody.total, tooBroad: nobody.tooBroad }).toEqual({ total: 0, tooBroad: false });
  });

  it("refuses a person who is blocked in the Organisation", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    await expect(organisationLog({ personId: ben, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
  });

  it("calls an erased person 'a former person' and hides their address", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "gone@example.org" });
    await writeOrganisationLog({ organisationId: s.organisation, kind: "Person blocked", actorId: s.owner, subjectPersonId: ben });
    await db().from("profiles").update({ erased_at: new Date().toISOString(), name: "Erased", email: null }).eq("id", ben).throwOnError();
    const e = (await organisationLog({ personId: s.owner, organisationId: s.organisation })).entries[0]!;
    expect(e.subject).toBe("a former person");
    expect(e.subjectEmail).toBeNull();
    expect(e.text).toContain("a former person");
  });

  it("words a change of Plan, a coming one and a withdrawn one", () => {
    const say = (more: object) => wordOrganisationLogLine({ kind: "Plan changed", actor: null, subject: null, workspace: null, ...more });
    expect(say({ plan: "Team", paid: true })).toBe("The Plan is now Team.");
    expect(say({ comingPlan: "Team", comingOn: "3 March 2027" })).toBe("The Plan changes to Team on 3 March 2027.");
    expect(say({ comingOn: "3 March 2027" })).toBe("The Plan ends on 3 March 2027.");
    expect(say({ withdrawn: true })).toBe("The coming change of the Plan was withdrawn.");
  });

  it("words every kind", () => {
    for (const kind of ORGANISATION_LOG_KINDS) expect(wordOrganisationLogLine({ kind, actor: "Anna", subject: "Ben", workspace: null })).toMatch(/\.$/);
  });
});

describe("a search that matches very many people", () => {
  it("still reads the log", async () => {
    const s = await setup();
    const ids = Array.from({ length: 1000 }, () => `t-${randomUUID()}`);
    cleanups.unshift(async () => { await db().from("organisation_log").delete().eq("organisation_id", s.organisation); for (let i = 0; i < ids.length; i += 100) await db().from("profiles").delete().in("id", ids.slice(i, i + 100)); });
    await db().from("profiles").insert(ids.map((id, i) => ({ id, name: `Manypeople ${i}`, role: "", color: "#000" }))).throwOnError();
    await db().from("organisation_log").insert(ids.map((id) => ({ organisation_id: s.organisation, kind: "Person blocked", actor_id: s.owner, subject_person_id: id }))).throwOnError();
    const found = await organisationLog({ personId: s.owner, organisationId: s.organisation }, { person: "Manypeople" });
    expect(found.total).toBe(1000);
  });
});
