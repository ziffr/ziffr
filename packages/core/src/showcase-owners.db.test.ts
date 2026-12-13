// The Showcase Runner and two things a Showcase File asks for, against the real database (GLOSSARY: Showcase, Dashboard, Metric):
// a Dashboard's `owner` gets the Dashboard, and the made-up history of a percentage stays between 0 and 100.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";
import { getMetrics } from "./workspace-data";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = structuredClone(checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!);
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `o${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let savedSetting: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

// The fund's Admin owns the portfolio Dashboard (which carries offered widgets), and one company gets a percentage that would pass 100.
const fund = file.workspaces.find((w) => w.slug === "fund")!;
const analyst = fund.people!.find((p) => p.id === "analyst")!;
for (const d of fund.dashboards!) d.owner = analyst.id;
file.workspaces.find((w) => w.slug === "alder-software")!.metrics.push({ id: "crash-free", name: "Crash-free rate", unit: "percent", aggregation: "last", shape: "volatile", level: 99.6 });

beforeAll(async () => {
  savedSetting = ((await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASES").maybeSingle()).data?.value as string | undefined) ?? null;
  await must(db().from("profiles").insert({ id: admin.personId, name: "Runner admin", role: "", color: "#000" }));
  await must(db().from("installation_admins").insert({ person_id: admin.personId }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterAll(async () => {
  await teardownShowcase(admin, ID).catch(() => undefined);
  await db().from("installation_admins").delete().eq("person_id", admin.personId);
  await db().from("profiles").delete().eq("id", admin.personId);
  if (savedSetting === null) await db().from("installation_settings").delete().eq("name", "ZIFFR_SHOWCASES");
  else await db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: savedSetting });
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
});

describe("the Showcase Runner: Dashboard owners and percentages", () => {
  it("gives a Dashboard to its owner, keeps a percentage within 0 to 100, and a second apply still works", async () => {
    await applyShowcase(admin, ID, file, ctx);
    const rows = (await must(db().from("workspaces").select("id, showcase_slug").eq("showcase_id", ID))) as { id: string; showcase_slug: string }[];
    const fundId = rows.find((r) => r.showcase_slug === "fund")!.id;
    const owners = (await must(db().from("dashboards").select("name, owner_id").eq("workspace_id", fundId))) as { name: string; owner_id: string }[];
    const person = (await must(db().from("profiles").select("id").eq("made_up_in", fundId).ilike("email", `${analyst.email.split("@")[0]}@%`).single())) as { id: string };
    expect(owners.length).toBe(fund.dashboards!.length);
    expect(owners.every((d) => d.owner_id === person.id)).toBe(true);

    const alder = rows.find((r) => r.showcase_slug === "alder-software")!;
    const rate = (await getMetrics(alder.id)).find((m) => m.name === "Crash-free rate")!;
    const values = (await must(db().from("observations").select("value").eq("workspace_id", alder.id).eq("metric_id", rate.id))) as { value: number }[];
    expect(values.length).toBeGreaterThan(5);
    expect(values.every((v) => v.value >= 0 && v.value <= 100)).toBe(true);

    const again = await applyShowcase(admin, ID, file, ctx);
    expect(again.workspaces.every((w) => w.action === "unchanged")).toBe(true);
    const read = await verifyShowcase(admin, ID, file, ctx);
    expect(read.ok, JSON.stringify(read).slice(0, 2000)).toBe(true);
  }, 240_000);
});
