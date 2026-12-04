// "Set up and ask" against the real database and the local Mailpit (spec 0080, ticket 13; GLOSSARY: Pack, Submitter,
// Prompt, Test Message, Trial Workspace, Outbox): the first request goes to the people of a set-up at once, once, with
// a test copy to the person pressing only; a trial whose invitations are locked asks nobody; people who stopped
// requests are held back; who may press is refused otherwise. Addresses end in .test, so nothing leaves the machine.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { askAfterSetUp } from "./pack-after-ask";
import { packAfter } from "./pack-after";
import { askingOpen } from "./pack-ask-gate";
import { startPackStep, type PackStartRef, type PackStartResult } from "./pack-start";
import type { StartChoices, StartPerson } from "./pack-start-steps";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const address = (who = "p") => `${who}-${randomUUID().slice(0, 8)}@example.test`;
const someone = (name: string, email = address()): StartPerson => ({ who: "new", name, email });
const FORECAST = { included: "ziffr/sales-forecast" } as const;
const forecast = (lead: StartPerson, ...sellers: StartPerson[]): StartChoices => ({ who: [{ position: "sales-lead", person: lead }], lines: sellers.map((person) => ({ repeat: "rep", person })), source: "typed", confirmed: { assistantTexts: true } });

async function space(options: { trial?: boolean } = {}) {
  const w = await workspace("Ask");
  cleanups.push(w.cleanup);
  if (options.trial) await w.trial(inDays(10));
  const owner = await w.person("owner", { email: address("owner") });
  return { ...w, owner, by: w.actor(owner) };
}

async function setUp(by: Actor, choices: StartChoices): Promise<PackStartResult> {
  const ref: PackStartRef = FORECAST;
  let step = await startPackStep(by, ref, choices);
  for (let i = 0; !step.done && i < 20; i++) step = await startPackStep(by, ref, choices, step.run);
  if (!step.done) throw new Error("The set-up did not finish.");
  return step.result;
}

const count = async (table: string, ws: string) => (await db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;
const promptsTo = async (ws: string, person: string) => (await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("submitter_id", person)).count ?? 0;

describe("Set up and ask", () => {
  it("asks nobody while a trial's invitations are locked, and sends nothing", async () => {
    const t = await space({ trial: true });
    const result = await setUp(t.by, forecast(someone("Lea Lead"), someone("Sam Seller")));
    expect(await askingOpen(t.by)).toBe(false);
    const before = { prompts: await count("prompts", t.id), deliveries: await count("deliveries", t.id) };
    const r = await askAfterSetUp(t.by, result.pack.installId, true);
    expect(r).toMatchObject({ asked: [], test: null });
    expect(r.why).toMatch(/Nobody can be asked yet/);
    expect({ prompts: await count("prompts", t.id), deliveries: await count("deliveries", t.id) }).toEqual(before);
  });

  it("asks the others once, the test copy goes to the person pressing only, and a second press asks nobody again", async () => {
    const t = await space();
    const sam = someone("Sam Seller");
    const result = await setUp(t.by, forecast(someone("Lea Lead"), sam));
    const id = result.pack.installId;
    const r = await askAfterSetUp(t.by, id, true);
    expect(r.asked.length).toBeGreaterThan(0);
    expect(r.asked.every((a) => a.state === "asked" || a.state === "kept")).toBe(true);
    expect(r.test?.way).toBe("email");
    // The test copy is the only message to the Owner; nobody who was asked got a Test Message.
    const { data: tests } = await db().from("deliveries").select("recipient_id").eq("workspace_id", t.id).eq("kind", "test");
    expect(tests?.map((d) => d.recipient_id)).toEqual([t.owner]);
    for (const a of r.asked) expect(await promptsTo(t.id, a.id)).toBeGreaterThan(0);
    const prompts = await count("prompts", t.id);
    const again = await askAfterSetUp(t.by, id, false);
    expect(again.asked.every((a) => a.state === "already")).toBe(true);
    expect(await count("prompts", t.id)).toBe(prompts);
  });

  it("sends one request for two presses at once", async () => {
    const t = await space();
    const result = await setUp(t.by, forecast(someone("Lea Lead"), someone("Sam Seller")));
    const id = result.pack.installId;
    await Promise.allSettled([askAfterSetUp(t.by, id, false), askAfterSetUp(t.by, id, false)]);
    const { data } = await db().from("prompts").select("metric_id, submitter_id, period_start").eq("workspace_id", t.id);
    const keys = (data ?? []).map((p) => `${p.metric_id}|${p.submitter_id}|${p.period_start}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeGreaterThan(0);
  });

  it("holds back a person who stopped requests by email: no message, and it says so", async () => {
    const t = await space();
    const result = await setUp(t.by, forecast(someone("Lea Lead"), someone("Sam Seller")));
    const id = result.pack.installId;
    const stopper = (await packAfter(t.by, id)).submitters.find((s) => s.person !== t.owner)!.person;
    await db().from("email_opt_outs").insert({ workspace_id: t.id, person_id: stopper });
    const r = await askAfterSetUp(t.by, id, false);
    expect(r.asked.find((a) => a.id === stopper)?.state).toBe("stopped");
    const { data } = await db().from("deliveries").select("mail_state").eq("workspace_id", t.id).eq("recipient_id", stopper);
    expect((data ?? []).every((d) => d.mail_state !== "sent")).toBe(true);
  });

  it("is refused to a Submitter, to a key, to a browser's wrong shapes and in the demo", async () => {
    const t = await space();
    const result = await setUp(t.by, forecast(someone("Lea Lead"), someone("Sam Seller")));
    const id = result.pack.installId;
    const member = await t.person("member", { email: address("m") });
    await expect(askAfterSetUp(t.actor(member, "member"), id, false)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAfterSetUp({ ...t.by, key: { id: "k", scopes: [] } } as unknown as Actor, id, false)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAfterSetUp(t.by, "1", false)).rejects.toBeInstanceOf(Forbidden);
    await expect(askAfterSetUp(t.by, id, "yes")).rejects.toBeInstanceOf(Forbidden);
    await expect(askAfterSetUp({ ...t.by, workspaceId: DEMO_WORKSPACE_ID }, id, false)).rejects.toThrow();
    // Another Workspace's install is not found for this actor.
    const other = await space();
    await expect(askAfterSetUp(other.by, id, false)).rejects.toThrow();
  });
});
