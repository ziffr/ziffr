// Saved forecast and correlation widgets on an Offered Metric (GLOSSARY: Offered Metric, Offer, View Link, Snapshot, Deck; spec 0088
// tickets 7 and 9). A widget that reads an offered series must carry nothing of it outside the target's members unless the Offer's
// beyond switch is on, must go dark when the switch turns off or the Offer ends, and must give a Guest only what an own tile would.
// What is placed is whatever `placeWidget` accepts; what an outsider receives is looked at as JSON for the name and the numbers.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { setOfferBeyondMembers } from "./offers";
import { workspace } from "./test/db-fixtures";
import { makeDeckFromDashboard } from "./deck-write";
import { showSnapshot, takeSnapshot } from "./snapshots";
import { createViewLink, openViewLink } from "./view-links";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
beforeEach(async () => { await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); });
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
}, 120_000);
const NAME = "Quokka pipeline";
// Distinctive numbers of the offered series. They carry decimals on purpose: a whole 4-figure number also turns up by chance in a payload
// that has nothing offered in it (a database id that reaches it on a long-lived CI database, the microsecond part of a timestamp), which
// made this file fail about one run in thirty. "7391.25" cannot be made by either.
const MARKS = ["7391.25", "8453.5", "9127.75"];
const day = () => new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

async function setup(template: "forecast" | "correlation") {
  const src = await workspace("Widget source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner"); await src.person("owner");
  const metric = await src.metric(owner, { name: NAME, unit: "EUR" });
  for (const [i, v] of MARKS.entries()) await src.value(metric.id, `2026-0${i + 1}-01`, Number(v));
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const id = `t-${randomUUID()}`; people.push(id);
  await must(db().from("profiles").insert({ id, name: "Member A", role: "", color: "#000" }));
  await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role: "member" }));
  const mine: Actor = { personId: id, workspaceId: target, role: "member" };
  const own = (await must(db().from("metrics").insert({ slug: `own-${randomUUID().slice(0, 8)}`, name: "Own line", owner_id: id, workspace_id: target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"] }).select("id").single())) as { id: number };
  for (const [i, v] of [3, 5, 4].entries()) await must(db().from("observations").insert({ metric_id: own.id, period_start: `2026-0${i + 1}-01`, value: v, source: "api", workspace_id: target }));
  const offer = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner }).select("id").single())) as { id: string };
  const board = await createDashboard(mine, "Board");
  const spec = { type: "spec" as const, template, metricIds: template === "forecast" ? [metric.id] : [metric.id, own.id] };
  let placed = true;
  try { await placeWidget(mine, board, spec); } catch { placed = false; }
  const srcOwner: Actor = { personId: owner, workspaceId: src.id, role: "owner" };
  return { src, metric, mine, board, offer, placed, flip: (on: boolean) => setOfferBeyondMembers(srcOwner, offer.id, on) };
}
type S = Awaited<ReturnType<typeof setup>>;
const carries = (payload: unknown) => { const j = JSON.stringify(payload); return j.includes(NAME) || MARKS.some((m) => j.includes(m)); };

const readers: { name: string; make: (s: S) => Promise<() => Promise<unknown>> }[] = [
  { name: "a live View Link", make: async (s) => { const t = await createViewLink(s.mine, "dashboard", s.board, { label: "L", expires: day(), frozen: false }); return () => openViewLink(t); } },
  { name: "a frozen View Link", make: async (s) => { const t = await createViewLink(s.mine, "dashboard", s.board, { label: "F", expires: day(), frozen: true }); return () => openViewLink(t); } },
  { name: "a Snapshot link", make: async (s) => {
    const snap = await takeSnapshot(s.mine, s.board, { kind: "month", start: "2026-01-01" }); await showSnapshot(s.mine, snap);
    const t = await createViewLink(s.mine, "dashboard", s.board, { label: "S", expires: day(), frozen: true, snapshotId: snap });
    return () => openViewLink(t);
  } },
  { name: "a live Deck link", make: async (s) => { const deck = await makeDeckFromDashboard(s.mine, s.board); const t = await createViewLink(s.mine, "deck", deck, { label: "D", expires: day(), frozen: false }); return () => openViewLink(t); } },
  { name: "a frozen Deck link", make: async (s) => { const deck = await makeDeckFromDashboard(s.mine, s.board); const t = await createViewLink(s.mine, "deck", deck, { label: "DF", expires: day(), frozen: true }); return () => openViewLink(t); } },
];

describe.each(["forecast", "correlation"] as const)("a saved %s widget on an Offered Metric", (template) => {
  describe.each(readers)("read through $name", (r) => {
    it("carries no offered name or number while the switch is off, even if switched on later for a copy made before", async () => {
      const s = await setup(template);
      const read = await r.make(s);
      expect(carries(await read())).toBe(false);
      await s.flip(true); // a copy made while the switch was off never gains the number
      if (r.name.includes("frozen") || r.name.includes("Snapshot")) expect(carries(await read())).toBe(false);
    });

    it("goes dark when the switch is turned off again and when the Offer is withdrawn", async () => {
      const s = await setup(template);
      await s.flip(true);
      const read = await r.make(s);
      expect(carries(await read())).toBe(true); // control: with the switch on the widget carries it like an own tile, so "nothing" below proves the cut
      await s.flip(false);
      expect(carries(await read())).toBe(false);
      await s.flip(true);
      await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offer.id));
      expect(carries(await read())).toBe(false);
    });
  });

  it("can be placed (so the cut above is of a real widget, not of a refused one)", async () => {
    expect((await setup(template)).placed).toBe(true);
  });
});
