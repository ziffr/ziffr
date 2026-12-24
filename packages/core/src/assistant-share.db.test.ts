// Share and View Link by spoken yes against the database (spec 0134, section 5, ticket #3600; GLOSSARY: Share Proposal,
// Assistant Proposal): a Share of Metrics or a dashboard given on the yes, a View Link held for five minutes, undo, stop, what
// only Ziffr confirms, and "This was not me".
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));
const mails = vi.hoisted(() => ({ sent: [] as { to: string; text: string }[], broken: false }));
vi.mock("./mail", async (original) => ({
  ...(await original<typeof import("./mail")>()),
  mailOn: async () => !mails.broken,
  sendMail: vi.fn(async (m: { to: string; text?: string }) => { mails.sent.push({ to: m.to, text: String(m.text ?? "") }); return { messageId: "stub" }; }),
}));

import { Refused, type KeyActor, type Scope } from "./actor";
import { actorOfKey, createAccessKey, KEY_ROW } from "./access-keys";
import { proposeShareWithKey } from "./api-share-proposals";
import { releaseHeldProposals, assistantActions, thisWasNotMe, undoConfirmed } from "./assistant-held";
import { ASSISTANT_PROPOSAL_HANDLERS } from "./assistant-handlers";
import { confirmAssistantProposal } from "./assistant-proposals";
import { shareHandler, viewLinkHandler } from "./assistant-share";
import { createDashboard, placeWidget, saveDashboardText } from "./dashboards";
import { db } from "./db";
import { confirmShareProposal, getShareProposal } from "./share-proposals";
import { takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:1", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const ALL: Scope[] = ["metrics:read", "dashboards:read", "shares:propose", "shares:confirm", "addresses:new"];
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  mails.sent.length = 0;
  vi.restoreAllMocks();
  for (const c of cleanups.splice(0).reverse()) await c();
});

async function setup(scopes: Scope[] = ALL) {
  const w = await workspace("Share by yes"); cleanups.push(w.cleanup);
  await db().from("workspaces").update({ assistants_act_after_yes: true }).eq("id", w.id);
  const me = await w.person("owner");
  await db().from("profiles").update({ email: `owner-${me}@example.test` }).eq("id", me);
  const keyFor = async (): Promise<KeyActor> => {
    // As signing an assistant in does: only an assistant's key may hold a permission for acting after a yes.
    const { id } = await createAccessKey(w.actor(me, "owner"), { name: "Assistant", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000 * 30).toISOString().slice(0, 10) });
    const client = `zc_${Math.random().toString(36).slice(2).padEnd(22, "A").slice(0, 22)}`;
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["https://assistant.example.test/cb"] });
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", id); await db().from("oauth_clients").delete().eq("id", client); });
    const { error } = await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client, scopes }).eq("id", id);
    if (error) throw new Error(error.message);
    // An assistant's key works only through its sign-in tokens; this is the step behind them.
    const { data: row } = await db().from("access_keys").select(KEY_ROW).eq("id", id).single();
    return (await actorOfKey(row!)) as KeyActor;
  };
  return { w, me, keyFor, key: await keyFor() };
}

/** As if the person had had time to hear it. */
const age = async (person: string) => {
  const { data } = await db().from("assistant_proposals").select("id, created_at, expires_at").eq("person_id", person).eq("state", "open");
  for (const r of data ?? []) {
    const back = (t: string) => new Date(Date.parse(t) - 6000).toISOString();
    await db().from("assistant_proposals").update({ created_at: back(r.created_at), expires_at: back(r.expires_at) }).eq("id", r.id);
  }
};
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const shares = async (w: string) => (await db().from("shares").select("object_type, object_id, role, user_id").eq("workspace_id", w)).data!;
const links = async (w: string) => (await db().from("view_links").select("id, revoked_at").eq("workspace_id", w)).data!;

async function world(scopes: Scope[] = ALL) {
  const s = await setup(scopes);
  const ben = await s.w.person("member");
  const m = await s.w.metric(s.me, { name: "Coffee" });
  const n = await s.w.metric(s.me, { name: "Cups" });
  const dash = await createDashboard(s.w.actor(s.me, "owner"), "Week");
  await placeWidget(s.w.actor(s.me, "owner"), dash, { type: "metric", id: m.id });
  return { ...s, ben, m, n, dash };
}
/** A database call that answers with an error. */
const broken = () => {
  const q: unknown = new Proxy({}, { get: (_, k) => (k === "then" ? (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "broken" } }).then(ok, no) : () => q) });
  return q as never;
};
/** Makes one kind of write to one table fail. */
function breakWrite(table: string, method: "delete" | "update") {
  const real = db().from.bind(db());
  vi.spyOn(db(), "from").mockImplementation((t: string) => { const q = real(t); if (t === table) q[method] = broken; return q; });
}
const yes = async (key: KeyActor, me: string, id: string) => { await age(me); return confirmAssistantProposal(key, id); };

describe("a Share by spoken yes", () => {
  it("reads back every Metric and the recipient, gives the Shares at once and takes back exactly them", async () => {
    const { w, me, ben, m, n, key } = await world();
    const p = await proposeShareWithKey(key, { metrics: [m.id, n.id], person: ben, role: "editor" });
    expect(p).toMatchObject({ how: "share", dashboard: null, role: "editor", preview: null });
    expect(p.confirm?.readBack).toContain("Coffee");
    expect(p.confirm?.readBack).toContain("Cups");
    expect(p.confirm?.readBack).toContain("as Editor");
    expect(await shares(w.id)).toHaveLength(0);
    expect((await yes(key, me, p.confirm!.id)).state).toBe("done");
    // Two Metrics are two Shares of the day's limit.
    expect((await db().from("assistant_proposals").select("uses").eq("person_id", me).single()).data?.uses).toEqual({ shares: 2 });
    expect((await shares(w.id)).map((x) => [x.object_id, x.role, x.user_id]).sort()).toEqual([[m.id, "editor", ben], [n.id, "editor", ben]].sort());
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("confirmed");
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("undone");
    expect(await shares(w.id)).toHaveLength(0);
  });

  it("leaves a Share whose role was changed since", async () => {
    const { w, me, ben, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, person: ben });
    expect(p.confirm?.readBack).toContain("(1 Metric)");
    await yes(key, me, p.confirm!.id);
    await db().from("shares").update({ role: "editor" }).eq("workspace_id", w.id);
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("stays");
    expect(await shares(w.id)).toHaveLength(1);
  });

  it("is not given once the dashboard holds other Metrics than were read back", async () => {
    const { w, me, ben, n, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, person: ben });
    await placeWidget(w.actor(me, "owner"), dash, { type: "metric", id: n.id });
    await expect(yes(key, me, p.confirm!.id)).rejects.toThrow();
    expect(await shares(w.id)).toHaveLength(0);
  });

  it("without the permission ends in the link alone, as before", async () => {
    const { w, ben, dash, key } = await world(["metrics:read", "dashboards:read", "shares:propose"]);
    const p = await proposeShareWithKey(key, { dashboard: dash, person: ben });
    expect(p.confirm).toBeNull();
    expect(p.url).toContain(`/actions/share/${p.id}`);
    expect(await shares(w.id)).toHaveLength(0);
  });

  it("refuses a View Link of Metrics, a Guest as Editor and both a dashboard and Metrics", async () => {
    const { w, m, dash, key } = await world();
    const guest = await w.person("guest");
    await expect(proposeShareWithKey(key, { metrics: [m.id], email: "jenny@example.test", ends: inDays(14) })).rejects.toThrow("dashboard");
    await expect(proposeShareWithKey(key, { metrics: [m.id], person: guest, role: "editor" })).rejects.toThrow("view");
    await expect(proposeShareWithKey(key, { metrics: [m.id], dashboard: dash, person: guest })).rejects.toThrow();
  });
});

describe("a View Link by spoken yes", () => {
  it("waits five minutes, then makes and emails the link, and can revoke it", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    expect(p.confirm?.readBack).toContain("jenny@example.test");
    const done = await yes(key, me, p.confirm!.id);
    expect(done.state).toBe("held");
    expect(await links(w.id)).toHaveLength(0);
    await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).eq("state", "held");
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    expect(await links(w.id)).toHaveLength(1);
    expect(mails.sent.some((x) => x.to === "jenny@example.test")).toBe(true);
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("undone");
    expect((await links(w.id))[0].revoked_at).not.toBeNull();
  });

  it("stopped while held, nothing is made and nothing waits in Ziffr", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await yes(key, me, p.confirm!.id);
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("stopped");
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("declined");
    expect(await links(w.id)).toHaveLength(0);
  });

  it("is confirmed only in Ziffr with live numbers, a message or more than 30 days", async () => {
    const { dash, key } = await world();
    for (const over of [{ live: true }, { message: "Hello" }, { ends: inDays(45) }]) {
      expect((await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14), ...over })).confirm).toBeNull();
    }
  });

  it("is confirmed only in Ziffr when it would show text nobody read out, or a Snapshot", async () => {
    const { w, me, dash, key } = await world();
    const propose = (over = {}) => proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14), ...over });
    const snapshot = await takeSnapshot(w.actor(me, "owner"), dash, { kind: "month", start: "2026-01-01" });
    await db().from("dashboard_snapshots").update({ shown_at: new Date().toISOString() }).eq("id", snapshot);
    expect((await propose({ snapshot })).confirm).toBeNull();
    await saveDashboardText(w.actor(me, "owner"), dash, { intro: "We are letting two people go." });
    expect((await propose()).confirm).toBeNull();
  });

  it("does not leave when what was read out changed while it waited, but new numbers do not stop it", async () => {
    const { w, me, m, dash, key } = await world();
    const held = async () => {
      const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
      expect((await yes(key, me, p.confirm!.id)).state).toBe("held");
    };
    const release = async () => {
      await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).eq("state", "held");
      await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    };
    await held();
    await db().from("dashboards").update({ name: "Salaries" }).eq("id", dash);
    await release();
    expect(await links(w.id)).toHaveLength(0);
    await held();
    await w.value(m.id, "2026-01-01", 7);
    await release();
    expect(await links(w.id)).toHaveLength(1);
  });

  it("does not say that no link was made when it cannot tell", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await db().from("share_proposals").update({ status: "confirmed", view_link_id: null, decided_at: new Date().toISOString() }).eq("id", p.id);
    const by = { personId: me, workspaceId: w.id };
    const args = { proposal: p.id };
    expect((await viewLinkHandler.undo!(by, args, null as never)).stays).toBe("whoever has the View Link");
  });

  it("'This was not me' also declines what waits for a confirmation", async () => {
    const { w, me, ben, m, dash, key } = await world();
    const first = await proposeShareWithKey(key, { metrics: [m.id], person: ben });
    await yes(key, me, first.confirm!.id);
    const waiting = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    const [row] = await assistantActions(w.actor(me, "owner"));
    await thisWasNotMe(w.actor(me, "owner"), row.id);
    expect((await getShareProposal(w.actor(me, "owner"), waiting.id))?.status).toBe("declined");
    expect(await shares(w.id)).toHaveLength(0);
  });
});

describe("when something fails", () => {
  it("does not say a Share was taken back when it could not be", async () => {
    const { w, me, ben, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, person: ben });
    await yes(key, me, p.confirm!.id);
    breakWrite("shares", "delete");
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("stays");
    vi.restoreAllMocks();
    expect(await shares(w.id)).toHaveLength(1);
  });

  it("does not say a View Link was revoked when it could not be", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await yes(key, me, p.confirm!.id);
    await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).eq("state", "held");
    await releaseHeldProposals(ASSISTANT_PROPOSAL_HANDLERS);
    breakWrite("view_links", "update");
    await expect(undoConfirmed(key, p.confirm!.id)).rejects.toThrow("could not be revoked");
    vi.restoreAllMocks();
    expect((await links(w.id))[0].revoked_at).toBeNull();
    expect((await undoConfirmed(key, p.confirm!.id)).outcome).toBe("undone");
  });

  it("keeps the proposal confirmed and says so when the rollback of a half-given Share fails", async () => {
    const { w, me, ben, m, n, key } = await world();
    const p = await proposeShareWithKey(key, { metrics: [m.id, n.id], person: ben });
    const real = db().from.bind(db());
    let inserts = 0;
    vi.spyOn(db(), "from").mockImplementation((t: string) => {
      const q = real(t);
      if (t !== "shares") return q;
      const insert = q.insert.bind(q);
      q.insert = ((row: never) => { if (++inserts > 1) throw new Error("died"); return insert(row); }) as typeof q.insert;
      q.delete = broken;
      return q;
    });
    await expect(confirmShareProposal(w.actor(me, "owner"), p.id, null)).rejects.toThrow("could be taken back");
    vi.restoreAllMocks();
    expect(await shares(w.id)).toHaveLength(1);
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("confirmed");
  });

  it("notes what it makes before the first Share", async () => {
    const { w, ben, m, n, key } = await world();
    const p = await proposeShareWithKey(key, { metrics: [m.id, n.id], person: ben });
    const noted: number[] = [];
    await shareHandler.run(key, { proposal: p.id }, async () => { noted.push((await shares(w.id)).length); });
    expect(noted).toEqual([0]);
    expect(await shares(w.id)).toHaveLength(2);
  });

  it("declines the waiting proposal of a person who has left", async () => {
    const s = await world();
    const proposal = await proposeShareWithKey(s.key, { dashboard: s.dash, email: "jenny@example.test", ends: inDays(14) });
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.me);
    await viewLinkHandler.drop!({ personId: s.me, workspaceId: s.w.id }, { proposal: proposal.id });
    expect((await db().from("share_proposals").select("status").eq("id", proposal.id).single()).data!.status).toBe("declined");
  });

  it("drops what waits on a second try when the first did not work", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await yes(key, me, p.confirm!.id);
    let tries = 0;
    const handlers = { ...ASSISTANT_PROPOSAL_HANDLERS, view_link: { ...viewLinkHandler, drop: async (...of: Parameters<NonNullable<typeof viewLinkHandler.drop>>) => {
      if (++tries === 1) throw new Error("busy");
      await viewLinkHandler.drop!(...of);
    } } };
    await expect(undoConfirmed(key, p.confirm!.id, handlers)).rejects.toThrow("Not everything could be taken back");
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("open");
    expect((await undoConfirmed(key, p.confirm!.id, handlers)).outcome).toBe("stopped");
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("declined");
  });

  it("declines the waiting proposal when the person could not be told, so it is stopped", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    mails.broken = true;
    try {
      expect((await yes(key, me, p.confirm!.id)).state).toBe("stopped");
    } finally {
      mails.broken = false;
    }
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("declined");
  });

  it("declines the waiting proposal when a stop arrives during a confirm that is then refused", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await age(me);
    const handlers = { ...ASSISTANT_PROPOSAL_HANDLERS, view_link: { ...viewLinkHandler, check: async () => {
      await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", me);
      throw new Refused("No longer possible.");
    } } };
    await expect(confirmAssistantProposal(key, p.confirm!.id, handlers)).rejects.toThrow("No longer possible.");
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("declined");
  });

  it("takes back what a half-done run made when a stop arrived during it", async () => {
    const { w, me, ben, m, key } = await world();
    const p = await proposeShareWithKey(key, { metrics: [m.id], person: ben, role: "viewer" });
    await age(me);
    let given = 0;
    const handlers = { ...ASSISTANT_PROPOSAL_HANDLERS, share: { ...shareHandler, run: async (...of: Parameters<typeof shareHandler.run>) => {
      await shareHandler.run(...of);
      given = (await shares(w.id)).length;
      await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", me);
      throw new Refused("It broke off.");
    } } };
    await expect(confirmAssistantProposal(key, p.confirm!.id, handlers)).rejects.toThrow("It broke off.");
    expect(given).toBe(1);
    expect(await shares(w.id)).toHaveLength(0);
  });

  it("declines the proposal when a stop arrives while the held one is being released", async () => {
    const { w, me, dash, key } = await world();
    const p = await proposeShareWithKey(key, { dashboard: dash, email: "jenny@example.test", ends: inDays(14) });
    await yes(key, me, p.confirm!.id);
    await db().from("assistant_proposals").update({ hold_until: new Date(Date.now() - 1000).toISOString() }).eq("person_id", me).eq("state", "held");
    await releaseHeldProposals({ ...ASSISTANT_PROPOSAL_HANDLERS, view_link: { ...viewLinkHandler, check: async (actor, args) => {
      const checked = await viewLinkHandler.check(actor, args);
      await db().from("assistant_proposals").update({ cancel_requested_at: new Date().toISOString() }).eq("person_id", me).eq("state", "confirmed");
      return checked;
    } } });
    expect(await links(w.id)).toHaveLength(0);
    expect((await getShareProposal(w.actor(me, "owner"), p.id))?.status).toBe("declined");
  });
});
