// Showcase File widening C against the real database (spec 0098; GLOSSARY: Showcase File): a small file with a deck (owned and
// shared), a Pack of Ziffr's own and a simulated Feed is built and verified with no difference; then one thing in each area is
// changed in the database and verify names exactly that area; a Feed has no key and nothing is sent.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";

const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile: () => undefined };
const ID = `v${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

const person = (id: string, role: string) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)} Test`, email: `${id}@widec.invalid`, role });
const checked = checkShowcase({
  format: "ziffr.showcase/1",
  organisation: { name: "Wide C Test" },
  workspaces: [{
    slug: "widec", name: "Wide C", timeZone: "UTC",
    people: [person("ana", "admin"), person("bo", "member"), person("cy", "member")],
    metrics: [
      { id: "sales", name: "Sales", aggregation: "sum", values: [10, 11, 12, 13, 14, 15], submittedBy: "bo", owner: "ana", submitters: ["bo"] },
      { id: "north", name: "Sales North", aggregation: "sum", values: [4, 5, 6, 7, 8, 9], submittedBy: "cy", owner: "ana", submitters: ["cy"] },
    ],
    decks: [{ name: "Board deck", owner: "bo", widgets: [{ view: "number", metric: "sales" }, { view: "number", metric: "north" }] }],
    shares: [{ deck: "Board deck", person: "cy", role: "viewer" }, { metric: "sales", person: "bo", role: "viewer" }, { metric: "north", person: "bo", role: "viewer" }],
    packs: [{ pack: "ziffr/sales" }],
    feeds: [{ name: "CRM (simulated)", system: "A CRM", metrics: ["north"] }],
  }],
});
if (!checked.ok) throw new Error(JSON.stringify(checked.mistakes));
const file = checked.expanded!;
const wsId = async () => ((await must(db().from("workspaces").select("id").eq("showcase_id", ID))) as { id: string }[])[0]!.id;

beforeAll(async () => {
  saved = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (saved === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: saved });
});

describe("Showcase File widening C", () => {
  it("builds a deck, a Pack and a simulated Feed, and verify finds no difference", async () => {
    const built = await applyShowcase(admin, ID, file, ctx);
    expect(built.verified?.differences).toEqual([]);
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences).toEqual([]);
    for (const area of ["Decks", "Slides", "Packs", "Feeds"]) expect(r.compared[area] ?? 0, area).toBeGreaterThan(0);
  });

  it("makes a Feed without any key, and nothing is sent", async () => {
    const id = await wsId();
    const feeds = (await must(db().from("feeds").select("person_id, name").eq("workspace_id", id))) as { person_id: string; name: string }[];
    expect(feeds.map((f) => f.name)).toEqual(["CRM (simulated)"]);
    const keys = (await must(db().from("access_keys").select("id").eq("workspace_id", id))) as unknown[];
    expect(keys).toEqual([]);
    const rows = (await must(db().from("deliveries").select("mail_state").eq("workspace_id", id))) as { mail_state: string }[];
    expect(rows.every((d) => d.mail_state === "outbox")).toBe(true);
  });

  it("refuses to hand a deck to an owner who does not see its Metrics", async () => {
    const other = `${ID}y`;
    const bad = { ...file, workspaces: [{ ...file.workspaces[0]!, shares: [], decks: [{ ...file.workspaces[0]!.decks![0]!, owner: "cy" }] }] };
    await expect(applyShowcase(admin, other, bad, ctx)).rejects.toThrow(/does not see the Metric/);
    await teardownShowcase(admin, other).catch(() => undefined);
  });

  it("names the area of each thing changed in the database", async () => {
    const id = await wsId();
    const deck = ((await must(db().from("decks").select("id").eq("workspace_id", id).eq("name", "Board deck"))) as { id: number }[])[0]!;
    await must(db().from("decks").update({ name: "Board deck renamed" }).eq("id", deck.id));
    await must(db().from("pack_installs").update({ version: "0.0.1" }).eq("workspace_id", id));
    const feed = ((await must(db().from("feeds").select("person_id").eq("workspace_id", id))) as { person_id: string }[])[0]!;
    await must(db().from("tokens").delete().eq("workspace_id", id).eq("submitter_id", feed.person_id));
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.ok).toBe(false);
    const paths = r.differences.map((d) => d.path);
    for (const part of [".decks", ".packs[", ".feeds["]) expect(paths.some((p) => p.includes(part)), part).toBe(true);
  });
});
