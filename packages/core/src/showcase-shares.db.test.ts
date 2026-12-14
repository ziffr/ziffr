// Owners and Shares of a Showcase against the real database (spec 0098; GLOSSARY: Showcase, Share, Metric Owner): after `apply`
// a made-up person sees exactly their own Workspace's Metrics and dashboard, read with the core's visibility functions as
// that person; a person of another Workspace sees nothing of it; a second `apply` changes nothing.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { getShares, visibleDashboards, visibleMetricIds } from "./access";
import { db } from "./db";
import { applyShowcase, teardownShowcase } from "./showcase-runner";
import { getMetrics } from "./workspace-data";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `s${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** The made-up person with this address start ("ceo@alder-software...") of one Workspace. */
async function person(workspaceId: string, local: string): Promise<string> {
  const rows = (await must(db().from("profiles").select("id, email").eq("made_up_in", workspaceId))) as { id: string; email: string }[];
  const found = rows.find((r) => r.email.startsWith(`${local}@`));
  if (!found) throw new Error(`no ${local}`);
  return found.id;
}
const seenMetrics = async (ws: string, who: string) => [...(await visibleMetricIds(ws, who, await getMetrics(ws)))];
/** Everything about Shares of a Workspace, to compare two runs. */
const sharesOf = async (ws: string) => JSON.stringify(((await must(db().from("shares").select("object_type, object_id, user_id, group_id, role").eq("workspace_id", ws))) as Record<string, unknown>[]).map((r) => JSON.stringify(r)).sort());

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); // the fund example places offered widgets, which the core allows only with Offers on
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
});

describe("Showcase owners and Shares", () => {
  it("shows each made-up person their own Workspace's Metrics and dashboard, and nobody another's", async () => {
    const report = await applyShowcase(admin, ID, file, ctx);
    const id = (slug: string) => report.workspaces.find((w) => w.slug === slug)!.id;
    const fund = id("fund"), alder = id("alder-software"), birch = id("birch-analytics");

    // The fund: written out. The partner owns ARR and sees headcount; the analyst owns headcount, sees ARR and may fill it in.
    const fundMetrics = await getMetrics(fund);
    const arr = fundMetrics.find((m) => m.name === "Portfolio ARR")!, heads = fundMetrics.find((m) => m.name === "Portfolio headcount")!;
    expect(arr.owner_id).toBe(await person(fund, "partner"));
    expect(heads.owner_id).toBe(await person(fund, "analyst"));
    const partner = await person(fund, "partner"), analyst = await person(fund, "analyst");
    // The partner also owns "ARR per head", the Metric calculated from Alder's offered numbers (spec 0104 ticket 8), so it is rightly theirs;
    // the analyst has no Share on it and does not see it.
    const perHead = fundMetrics.find((m) => m.name === "ARR per head")!;
    expect(perHead.owner_id).toBe(partner);
    expect((await seenMetrics(fund, partner)).sort()).toEqual([arr.id, heads.id, perHead.id].sort());
    expect((await seenMetrics(fund, analyst)).sort()).toEqual([arr.id, heads.id].sort());
    expect((await must(db().from("shares").select("role").eq("workspace_id", fund).eq("object_type", "metric").eq("object_id", arr.id).eq("user_id", analyst)))).toEqual([{ role: "editor" }]);
    expect((await visibleDashboards(fund, analyst, await sharesRows(fund), true)).length).toBe(2); // Portfolio overview and the Fund Portfolio of offered widgets

    // A company: nothing written about owners or Shares, so the first Admin (the chief executive) owns and the finance lead sees all.
    const metrics = await getMetrics(alder);
    const everything = metrics.map((m) => m.id).sort();
    const ceo = await person(alder, "ceo"), cfo = await person(alder, "cfo");
    expect((await seenMetrics(alder, ceo)).sort()).toEqual(everything);
    expect((await seenMetrics(alder, cfo)).sort()).toEqual(everything);
    expect(metrics.find((m) => m.name === "Revenue growth")!.owner_id).toBe(ceo);
    expect(metrics.find((m) => m.id !== undefined && m.owner_id === cfo)?.name.toLowerCase()).toMatch(/arr|annual/);
    expect((await visibleDashboards(alder, cfo, await sharesRows(alder), true)).length).toBeGreaterThan(0);

    // A person of another Workspace sees nothing of it: not by id, and not by being asked about its Metrics.
    const stranger = await person(birch, "ceo");
    expect(await seenMetrics(alder, stranger)).toEqual([]);
    expect((await visibleDashboards(alder, stranger, await sharesRows(alder), true)).length).toBe(0);
  });

  it("changes nothing when applied again", async () => {
    const rows = (await must(db().from("workspaces").select("id, showcase_slug").eq("showcase_id", ID))) as { id: string }[];
    const before = await Promise.all(rows.map((r) => sharesOf(r.id)));
    const again = await applyShowcase(admin, ID, file, ctx);
    expect(again.workspaces.every((w) => w.action === "unchanged")).toBe(true);
    expect(await Promise.all(rows.map((r) => sharesOf(r.id)))).toEqual(before);
  });

  it("shares nothing when the file says `shares: []`, so the made-up person sees only what they own or are asked for", async () => {
    const alder = file.workspaces.find((w) => w.slug === "alder-software")!;
    const none = { ...file, workspaces: [{ ...alder, offers: [], acceptsOffers: false, shares: [] }] };
    const other = `${ID}x`;
    try {
      const r = await applyShowcase(admin, other, none, ctx);
      const ws = r.workspaces[0]!.id;
      const cfo = await person(ws, "cfo");
      const seen = await seenMetrics(ws, cfo);
      const owned = (await getMetrics(ws)).filter((m) => m.owner_id === cfo).map((m) => m.id);
      // A Submitter or a Stand-in sees the Metric they are asked for, by a Token and not a Share (a Stand-in of the file, widening B).
      const asked = ((await must(db().from("tokens").select("metric_id, submitter_id, stand_in_id").eq("workspace_id", ws))) as { metric_id: number; submitter_id: string; stand_in_id: string | null }[])
        .filter((t) => t.submitter_id === cfo || t.stand_in_id === cfo).map((t) => t.metric_id);
      expect(seen.sort()).toEqual([...new Set([...owned, ...asked])].sort());
    } finally {
      await teardownShowcase(admin, other);
    }
  });
});

const sharesRows = (ws: string) => getShares(ws, true);
