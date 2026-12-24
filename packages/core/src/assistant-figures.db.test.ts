// Figures by spoken yes (spec 0134, section 6, ticket #3602; GLOSSARY: Figures Message), against the local database.
// Needs `supabase start`.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("./mail", async (original) => ({
  ...(await original<typeof import("./mail")>()),
  mailOn: async () => true,
  sendMail: vi.fn(async (m: { to: string; subject: string; text?: string }) => { mails.sent.push({ to: m.to, subject: m.subject, text: String(m.text ?? "") }); }),
}));

import type { KeyActor, Scope } from "./actor";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { deckMailHandler, proposeDeckMail, proposeFigures } from "./assistant-figures";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";
import { releaseHeldProposals, thisWasNotMe, undoConfirmed } from "./assistant-held";
import { connectorsView } from "./page-data";
import { confirmAssistantProposal } from "./assistant-proposals";
import { auditLog } from "./audit-log";
import { db } from "./db";
import { DeckPdfBusy } from "./deck-pdf";
import { sendDelivery } from "./mail";
import { createTotal } from "./total-changes";
import { closeTotal, openTotal, totalOpening } from "./total-opening";
import { prepareDeckMail } from "./deck-mails";
import { workspace, opened } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  mails.sent.length = 0;
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(scopes: Scope[] = ["metrics:read", "figures:send", "addresses:new", "decks:read", "decks:send"]) {
  const w = await workspace("Figures by yes"); cleanups.push(w.cleanup);
  await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
  const me = await w.person("owner");
  await db().from("profiles").update({ email: `owner-${me}@example.test` }).eq("id", me);
  const { id } = await createAccessKey(w.actor(me, "owner"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
  const client = `zc_${Math.random().toString(36).slice(2).padEnd(22, "A").slice(0, 22)}`;
  await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
  cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); await db().from("oauth_clients").delete().eq("id", client); });
  const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes }).eq("id", id);
  if (error) throw new Error(error.message);
  const { data: row } = await db().from("access_keys").select(KEY_ROW).eq("id", id).single();
  const key = (await actorOfKey(row!)) as KeyActor;
  const metric = await w.metric(me, { name: "Revenue", unit: "EUR" });
  await w.value(metric.id, "2026-10-01", 111, me);
  await w.value(metric.id, "2026-11-01", 222, me);
  return { w, me, key, metric };
}

const share = async (w: string, metric: number, person: string) => { const { error } = await db().from("shares").insert({ workspace_id: w, object_type: "metric", object_id: metric, user_id: person, role: "viewer" }); if (error) throw new Error(error.message); };
/** As if the person had had time to hear it. */
const age = async (person: string) => {
  const { data } = await db().from("assistant_proposals").select("id, created_at, expires_at").eq("person_id", person).eq("state", "open");
  for (const r of data ?? []) {
    const back = (t: string) => new Date(Date.parse(t) - 6000).toISOString();
    await db().from("assistant_proposals").update({ created_at: back(r.created_at), expires_at: back(r.expires_at) }).eq("id", r.id);
  }
};
const due = async (person: string) => { await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", person).eq("state", "held"); };
const address = () => `chair-${Math.random().toString(36).slice(2, 10)}@example.test`;
const confirm = async (s: Awaited<ReturnType<typeof setup>>, id: string) => { await age(s.me); return confirmAssistantProposal(s.key, id); };
const deliveries = async (w: string, to: string) => opened("deliveries", w, (await db().from("deliveries").select("id, body, subject, workspace_id").eq("recipient_id", to)).data);

describe("figures by spoken yes, inside the Workspace", () => {
  it("goes at once to someone who sees the Metric, with the value as it is when sent", async () => {
    const s = await setup();
    const other = await s.w.person("admin", { email: `a-${s.me}@example.test` });
    await share(s.w.id, s.metric.id, other);
    const p = await proposeFigures(s.key, { metrics: [s.metric.id], to: { person: other } });
    expect(p.readBack).toContain("222");
    expect(JSON.stringify(p.facts)).not.toContain("222");
    await db().from("observations").insert({ metric_id: s.metric.id, period_start: "2026-11-01", value: 333, submitter_id: s.me, source: "api", workspace_id: s.w.id });
    const done = await confirm(s, p.id);
    expect(done.state).toBe("done");
    const [d] = await deliveries(s.w.id, other);
    expect(d.body).toContain("333");
    expect(d.body).toContain(`/metrics/${s.metric.slug}`);
  });

  it("is refused for someone who may not see it, and for a value waiting for Approval", async () => {
    const s = await setup();
    const member = await s.w.person("member");
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], to: { person: member } })).rejects.toThrow(/may not see/);
    await db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-11-01", state: "approval", workspace_id: s.w.id });
    const other = await s.w.person("admin");
    await share(s.w.id, s.metric.id, other);
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], period: "2026-11-15", to: { person: other } })).rejects.toThrow(/Approval/);
  });

  it("needs the permission and the Workspace setting", async () => {
    const s = await setup(["metrics:read"]);
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], to: { email: address() } })).rejects.toThrow();
    const t = await setup();
    await db().from("workspaces").update({ assistants_act_after_yes: false }).eq("id", t.w.id);
    await expect(proposeFigures(t.key, { metrics: [t.metric.id], to: { email: address() } })).rejects.toThrow();
  });
});

describe("figures by spoken yes, to an outside address", () => {
  it("waits, then leaves in fixed words with the stop link and counts as a Deck Mail", async () => {
    const s = await setup(); const to = address();
    const p = await proposeFigures(s.key, { metrics: [s.metric.id], to: { email: to } });
    expect((await confirm(s, p.id)).state).toBe("held");
    expect(mails.sent.filter((m) => m.to === to)).toHaveLength(0);
    await due(s.me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    const [mail] = mails.sent.filter((m) => m.to === to);
    expect(mail.text).toContain("222");
    expect(mail.text).toContain("/api/unsubscribe/deck-mails/");
    const { data } = await db().from("deck_mails").select("format, status, deck_id").eq("workspace_id", s.w.id);
    expect(data).toEqual([{ format: "figures", status: "sent", deck_id: null }]);
  });

  it("can be stopped while held", async () => {
    const s = await setup(); const to = address();
    const p = await proposeFigures(s.key, { metrics: [s.metric.id], to: { email: to } });
    await confirm(s, p.id);
    expect((await undoConfirmed(s.key, p.id)).outcome).toBe("stopped");
    await due(s.me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(mails.sent.filter((m) => m.to === to)).toHaveLength(0);
  });

  it("takes only Metrics the person owns, never in a Trial, never to a member", async () => {
    const s = await setup();
    const other = await s.w.person("admin", { email: `b-${s.me}@example.test` });
    const theirs = await s.w.metric(other, { name: "Theirs" });
    await s.w.value(theirs.id, "2026-11-01", 5, other);
    await share(s.w.id, theirs.id, s.me);
    await expect(proposeFigures(s.key, { metrics: [theirs.id], to: { email: address() } })).rejects.toThrow(/you own/);
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], to: { email: `b-${s.me}@example.test` } })).rejects.toThrow(/Name them/);
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], to: { email: "ann@exämple.test" } })).rejects.toThrow(/by ear/);
    await s.w.trial("2099-01-01");
    await expect(proposeFigures(s.key, { metrics: [s.metric.id], to: { email: address() } })).rejects.toThrow();
  });
});

describe("a Deck Mail to a new address by spoken yes", () => {
  it.each(["stop", "not me"] as const)("leaves no waiting mail behind when held and taken back: %s", async (how) => {
    const s = await setup();
    const slide = { id: "sl_1", type: "cover", metrics: [], options: {}, headline: null, hidden: false, answers: [] };
    const { data: deck } = await db().from("decks").insert({ name: "Quarter", made: true, owner_id: s.me, workspace_id: s.w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide] } }).select("id").single();
    const prepared = await prepareDeckMail(s.key, { deck: deck!.id as number, format: "powerpoint", email: address() });
    const p = await proposeDeckMail(s.key, { deckMail: prepared.id });
    expect((await confirm(s, p.id)).state).toBe("held");
    if (how === "stop") expect((await undoConfirmed(s.key, p.id)).outcome).toBe("stopped");
    else {
      const { data: held } = await db().from("assistant_proposals").select("id").eq("person_id", s.me).eq("state", "held").single();
      await thisWasNotMe(s.w.actor(s.me, "owner"), held!.id);
    }
    const { data: row } = await db().from("deck_mails").select("status").eq("id", prepared.id).single();
    expect(row!.status).toBe("declined");
  });

  it("does not wait again when stopped during a send that is then refused", async () => {
    const s = await setup();
    const slide = { id: "sl_1", type: "cover", metrics: [], options: {}, headline: null, hidden: false, answers: [] };
    const { data: deck } = await db().from("decks").insert({ name: "Quarter", made: true, owner_id: s.me, workspace_id: s.w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide] } }).select("id").single();
    const prepared = await prepareDeckMail(s.key, { deck: deck!.id as number, format: "powerpoint", email: address() });
    const p = await proposeDeckMail(s.key, { deckMail: prepared.id });
    expect((await confirm(s, p.id)).state).toBe("held");
    await due(s.me);
    // Stopped while the file is being made, and the making is then busy: the mail is reopened by the send.
    const file = async () => {
      expect((await undoConfirmed(s.key, p.id)).outcome).toBe("pending");
      throw new DeckPdfBusy("Busy.");
    };
    await releaseHeldProposals({ ...ASSISTANT_PROPOSAL_HANDLERS, deck_mail: deckMailHandler(file) as never });
    const { data: row } = await db().from("deck_mails").select("status").eq("id", prepared.id).single();
    expect(row!.status).toBe("declined");
  });

  it("leaves after the hold and approves nothing", async () => {
    const s = await setup(); const to = address();
    const slide = { id: "sl_1", type: "cover", metrics: [], options: {}, headline: null, hidden: false, answers: [] };
    const { data: deck } = await db().from("decks").insert({ name: "Quarter", made: true, owner_id: s.me, workspace_id: s.w.id, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide] } }).select("id").single();
    const prepared = await prepareDeckMail(s.key, { deck: deck!.id as number, format: "powerpoint", email: to });
    const p = await proposeDeckMail(s.key, { deckMail: prepared.id });
    expect(p.readBack).toContain(to);
    expect((await confirm(s, p.id)).state).toBe("held");
    await due(s.me);
    const file = async () => ({ filename: "Quarter.pptx", content: Buffer.from("slides") });
    await releaseHeldProposals({ ...ASSISTANT_PROPOSAL_HANDLERS, deck_mail: deckMailHandler(file) as never });
    expect(mails.sent.filter((m) => m.to === to)).toHaveLength(1);
    const { data: approved } = await db().from("deck_mail_approvals").select("id").eq("workspace_id", s.w.id);
    expect(approved).toHaveLength(0);
    const told = mails.sent.find((m) => m.subject === "A deck was sent for you")!;
    expect(told.text).toContain("This was not me");
    expect(told.text).not.toContain("approved this address");
  });
});

/** A Total over two of the person's Metrics, closed unless opened. */
async function withTotal(s: Awaited<ReturnType<typeof setup>>) {
  const costs = await s.w.metric(s.me, { name: "Costs", unit: "EUR" });
  await s.w.value(costs.id, "2026-11-01", 5, s.me);
  const owner = s.w.actor(s.me);
  const total = await createTotal(owner, { name: "Sum", parts: [s.metric.id, costs.id] }, { recordCreated: async () => undefined, promptSubmitter: async () => false as const });
  const open = async () => openTotal(owner, total.id, (await totalOpening(owner, total.id)).fingerprint);
  return { costs, total, owner, open };
}

describe("figures of a closed Total", () => {
  it("go inside only to someone who sees everything it adds up", async () => {
    const s = await setup();
    const t = await withTotal(s);
    const other = await s.w.person("admin");
    await share(s.w.id, t.total.id, other);
    await share(s.w.id, s.metric.id, other);
    await expect(proposeFigures(s.key, { metrics: [t.total.id], to: { person: other } })).rejects.toThrow(/closed Total/);
    await share(s.w.id, t.costs.id, other);
    expect((await proposeFigures(s.key, { metrics: [t.total.id], to: { person: other } })).readBack).toContain("227");
  });

  it("go outside only with everything it adds up, or while open", async () => {
    const s = await setup();
    const t = await withTotal(s);
    await expect(proposeFigures(s.key, { metrics: [t.total.id], to: { email: address() } })).rejects.toThrow(/closed Total/);
    await expect(proposeFigures(s.key, { metrics: [t.total.id, s.metric.id, t.costs.id], to: { email: address() } })).resolves.toBeTruthy();
    await t.open();
    await expect(proposeFigures(s.key, { metrics: [t.total.id], to: { email: address() } })).resolves.toBeTruthy();
  });
});

describe("a queued figures message", () => {
  const queued = async (s: Awaited<ReturnType<typeof setup>>, person: string, metric: number) => {
    // Quiet Hours would hold it; here it is put back in the queue as a waiting one stands.
    const p = await proposeFigures(s.key, { metrics: [metric], to: { person } });
    await confirm(s, p.id);
    const [d] = await deliveries(s.w.id, person);
    await db().from("deliveries").update({ mail_state: "queued", attempts: 0, last_error: null }).eq("id", d.id);
    mails.sent.length = 0;
    return d.id as number;
  };
  const why = async (id: number) => (await db().from("deliveries").select("mail_state, last_error").eq("id", id).single()).data;

  it("does not leave once its recipient may not see the Metric, or has left", async () => {
    for (const gone of ["shares", "memberships"] as const) {
      const s = await setup();
      const other = await s.w.person("admin");
      await share(s.w.id, s.metric.id, other);
      const id = await queued(s, other, s.metric.id);
      await db().from(gone).delete().eq("workspace_id", s.w.id).eq("user_id", other);
      await sendDelivery(id, {} as never);
      expect(await why(id)).toEqual({ mail_state: "failed", last_error: "Not sent." });
      expect(mails.sent).toHaveLength(0);
    }
  });

  it("does not leave once its Total was closed", async () => {
    const s = await setup();
    const t = await withTotal(s);
    await t.open();
    const other = await s.w.person("admin");
    await share(s.w.id, t.total.id, other);
    const id = await queued(s, other, t.total.id);
    await closeTotal(t.owner, t.total.id);
    await sendDelivery(id, {} as never);
    expect(await why(id)).toEqual({ mail_state: "failed", last_error: "Not sent." });
  });
});

describe("what a figures message says and records", () => {
  it("breaks links and control characters in a unit", async () => {
    const s = await setup();
    await db().from("metrics").update({ unit: "x\nhttps://evil.test" }).eq("id", s.metric.id);
    const p = await proposeFigures(s.key, { metrics: [s.metric.id], to: { email: address() } });
    expect(p.readBack).toContain("https: //evil.test");
    expect(p.readBack).not.toContain("\n");
  });

  it("is in the Audit Log before it leaves outside, without a figure, and Owners get a fitting subject", async () => {
    const s = await setup(); const to = address();
    const boss = await s.w.person("owner", { email: `boss-${s.me}@example.test` });
    const p = await proposeFigures(s.key, { metrics: [s.metric.id], to: { email: to } });
    await confirm(s, p.id);
    expect(mails.sent.find((m) => m.to === `boss-${s.me}@example.test`)?.subject, boss).toMatch(/Figures/);
    await due(s.me);
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    const { events } = await auditLog(s.w.actor(s.me), { kind: "deck_mail.figures_sent" });
    expect(events[0]?.details).toMatchObject({ to, metrics: [String(s.metric.id)] });
    expect(JSON.stringify(events[0]?.details)).not.toContain("222");
  });
});

describe("a figures message in the Outbox", () => {
  const listed = async (s: Awaited<ReturnType<typeof setup>>, person: string) => (await connectorsView(s.w.actor(person, "admin"))).deliveries;
  const sent = async (s: Awaited<ReturnType<typeof setup>>, person: string, metric: number) => {
    const p = await proposeFigures(s.key, { metrics: [metric], to: { person } });
    await confirm(s, p.id);
  };

  it("is listed only while the reader sees the Metric", async () => {
    const s = await setup();
    const other = await s.w.person("admin");
    await share(s.w.id, s.metric.id, other);
    await sent(s, other, s.metric.id);
    const [d] = await listed(s, other);
    expect(String(d.body)).toContain("222");
    expect((d as Record<string, unknown>).figures_metrics).toBeUndefined();
    await db().from("shares").delete().eq("workspace_id", s.w.id).eq("user_id", other);
    expect(await listed(s, other)).toHaveLength(0);
  });

  it("is not listed once its Total was closed to the reader", async () => {
    const s = await setup();
    const t = await withTotal(s);
    await t.open();
    const other = await s.w.person("admin");
    await share(s.w.id, t.total.id, other);
    await sent(s, other, t.total.id);
    expect(await listed(s, other)).toHaveLength(1);
    await closeTotal(t.owner, t.total.id);
    expect(await listed(s, other)).toHaveLength(0);
  });
});
