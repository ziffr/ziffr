// The About you chapter and the invited person's start against the real database (spec 0151; GLOSSARY: First Steps,
// Invitation): only the Owner of a Workspace First Steps made saves the first, only someone who joined the Workspace
// gets the second, and it offers nothing their role does not allow.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { myBusinessFunction } from "./business-function";
import { db } from "./db";
import { createFirstStepsWorkspace } from "./first-steps";
import { NO_ANSWERS } from "./first-steps-screens";
import { acceptInvitation, createInviteLink, inviteByEmail } from "./invitations";
import { organisationToRename } from "./organisations";
import { companyNameOpen, finishInvitedStart, invitedStart, saveFirstStepsAbout, saveInvitedAbout, saveStartingName, startingName } from "./onboarding";
import { workspace } from "./test/db-fixtures";
import { workspaceProfile } from "./workspace-settings";
import { setupGuide } from "./setup-guide";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
// As a hosted Installation: the shared local database may hold trial days, which make no Workspace without the key.
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(32); process.env.ZIFFR_TRIAL_MAX = "100000"; });
afterEach(() => { delete process.env.ZIFFR_CLOUD_KEY; delete process.env.ZIFFR_TRIAL_MAX; });
async function ws() { const w = await workspace("Nord Co"); cleanups.push(w.cleanup); return w; }

/** A person in no Workspace, as after a first sign-in. */
async function newcomer(name = "New person", email: string | null = null) {
  const id = `t-${randomUUID()}`;
  const { error } = await db().from("profiles").insert({ id, name, role: "", color: "#000", email });
  if (error) throw error;
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
  return id;
}
const nameOf = async (id: string) => (await db().from("profiles").select("name").eq("id", id).single()).data!.name;

async function joined(role: "member" | "guest", byLink = false) {
  const w = await ws();
  const sara = await w.person("owner");
  const email = `${randomUUID().slice(0, 8)}@example.test`;
  const person = await newcomer("Nia Berg");
  const token = byLink ? await createInviteLink(w.actor(sara), role) : (await inviteByEmail(w.actor(sara), { email, role })).token;
  await acceptInvitation({ personId: person, verifiedEmail: byLink ? null : email }, token);
  return { w, sara, person, actor: w.actor(person, role) };
}

describe("the name First Steps starts with", () => {
  it("can be given before there is a Workspace, within the profile's own limits", async () => {
    const address = `sam${randomUUID().slice(0, 8)}@example.test`;
    const id = await newcomer(address.split("@")[0], address);
    await expect(saveStartingName({ personId: id }, "  ")).rejects.toBeInstanceOf(Refused);
    await expect(saveStartingName({ personId: id }, "x".repeat(81))).rejects.toBeInstanceOf(Refused);
    await expect(saveStartingName({ personId: id }, { name: "Sam" })).rejects.toBeInstanceOf(Refused);
    expect(await saveStartingName({ personId: id }, " Sam Roy ")).toBe("Sam Roy");
    expect(await startingName({ personId: id })).toBe("Sam Roy");
  });

  it("is the profile's name, or blank where it is only the address", async () => {
    const at = () => `n${randomUUID().slice(0, 8)}@example.test`;
    expect(await startingName({ personId: await newcomer("Anna Berg", at()) })).toBe("Anna Berg");
    const address = at();
    expect(await startingName({ personId: await newcomer(address.split("@")[0], address) })).toBe("");
  });
});

describe("saving About you", () => {
  it("saves the Owner's name, Business Function and Industry, and refuses anyone else", async () => {
    const person = await newcomer();
    const { workspaceId } = await createFirstStepsWorkspace(person, { ...NO_ANSWERS, name: "Acme", timeZone: "Europe/Berlin", weekStart: 1 });
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", workspaceId); });
    const owner: Actor = { personId: person, workspaceId, role: "owner" };
    // Nothing picked is no refusal: the name is still saved.
    await saveFirstStepsAbout(owner, { name: "Anna Berg", area: "", industry: "", company: "" });
    await saveFirstStepsAbout(owner, { name: "Anna Berg", area: "sales", industry: "saas", company: "" });
    expect(await nameOf(person)).toBe("Anna Berg");
    expect(await myBusinessFunction(owner)).toBe("sales");
    expect((await workspaceProfile(owner)).industry).toBe("saas");

    await expect(saveFirstStepsAbout(owner, { name: "x", role: "admin" })).rejects.toBeInstanceOf(Refused);
    await expect(saveFirstStepsAbout(owner, "x")).rejects.toBeInstanceOf(Refused);
    const other = await newcomer("Other");
    await expect(saveFirstStepsAbout({ personId: other, workspaceId, role: "member" }, { name: "Mallory" })).rejects.toBeInstanceOf(Forbidden);
    expect(await nameOf(other)).toBe("Other");
  });
});

describe("the company after the Workspace exists", () => {
  it("is asked until the new Organisation has a name of its own, and only of who may rename it", async () => {
    await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
    const person = await newcomer("Anna Berg");
    const { workspaceId } = await createFirstStepsWorkspace(person, { ...NO_ANSWERS, name: "Acme" });
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", workspaceId); });
    const owner: Actor = { personId: person, workspaceId, role: "owner" };
    expect(await companyNameOpen(owner)).toBe(true);
    expect(await companyNameOpen({ personId: await newcomer(), workspaceId, role: "member" })).toBe(false);
    await saveFirstStepsAbout(owner, { name: "Anna Berg", company: "Acme Ltd" });
    expect(await companyNameOpen(owner)).toBe(false);
    // An Organisation that has been named keeps its name.
    await saveFirstStepsAbout(owner, { name: "Anna Berg", company: "Other Ltd" });
    expect((await organisationToRename(owner))?.name).toBe("Acme Ltd");
  });
});

describe("What was asked in About you", () => {
  it("is not asked again by the Setup Guide, answered or left out", async () => {
    for (const area of ["", "sales"]) {
      const person = await newcomer();
      const { workspaceId } = await createFirstStepsWorkspace(person, { ...NO_ANSWERS, name: "Acme" });
      cleanups.push(async () => { await db().from("workspaces").delete().eq("id", workspaceId); });
      const owner: Actor = { personId: person, workspaceId, role: "owner" };
      await saveFirstStepsAbout(owner, { name: "Anna", area });
      const guide = (await setupGuide(owner))!;
      expect(guide.steps.find((s) => s.id === "about")).toMatchObject({ done: true, ticked: Boolean(area), skipped: !area });
      expect(guide.next).not.toBe("about");
    }
  });

  it("is the same for an invited person", async () => {
    const { actor } = await joined("member");
    await saveInvitedAbout(actor, { name: "Nia", area: "" });
    const guide = (await setupGuide(actor))!;
    expect(guide.steps.find((s) => s.id === "about")).toMatchObject({ done: true, skipped: true });
    expect(guide.next).toBe("ways");
  });
});

describe("the invited person's start", () => {
  it("is offered to a member invited by email or by link, until finished", async () => {
    for (const byLink of [false, true]) {
      const { actor, person } = await joined("member", byLink);
      expect(await invitedStart(actor)).toMatchObject({ workspaceName: "Nord Co", name: "Nia Berg", area: { value: null }, asked: [], mayCreate: true, hasDashboards: false });
      await saveInvitedAbout(actor, { name: "Nia B.", area: "sales" });
      expect(await nameOf(person)).toBe("Nia B.");
      expect(await myBusinessFunction(actor)).toBe("sales");
      await finishInvitedStart(actor);
      expect(await invitedStart(actor)).toBeNull();
    }
  });

  it("asks a Guest for no Business Function and offers no creating", async () => {
    const { actor } = await joined("guest");
    expect(await invitedStart(actor)).toMatchObject({ area: null, mayCreate: false });
    await expect(saveInvitedAbout(actor, { area: "sales" })).rejects.toBeInstanceOf(Forbidden);
  });

  it("is there for someone added any other way, and not for the Owner", async () => {
    const w = await ws();
    const sara = w.actor(await w.person("owner"));
    expect(await invitedStart(sara)).toBeNull();
    await expect(saveInvitedAbout(sara, { name: "x" })).rejects.toBeInstanceOf(Forbidden);
    await expect(finishInvitedStart(sara)).rejects.toBeInstanceOf(Forbidden);
    // As a domain join approval adds them: a membership and nothing else.
    const ben = w.actor(await w.person("member"), "member");
    expect(await invitedStart(ben)).toMatchObject({ workspaceName: "Nord Co", mayCreate: true });
  });
});
