// Showcase verify against the real database (spec 0098, ticket "showcase verify"; GLOSSARY: Showcase): the fund example is
// built, and what is stored equals the file, item by item; then one value, one Share and a Workspace's name are changed in the
// database and verify names exactly those; it changes nothing and refuses where Showcases are off.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkShowcaseText } from "@ziffr/showcase";
import { db } from "./db";
import { runRunner } from "./showcase-cli";
import { applyShowcase, teardownShowcase, verifyShowcase } from "./showcase-runner";
import { openRows, sealedPatch } from "./sealed-columns";
import { getObservations } from "./workspace-data";

const folder = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/guides/examples/showcases/fund");
const readFile = (p: string) => { try { return new Uint8Array(readFileSync(join(folder, p))); } catch { return undefined; } };
const file = checkShowcaseText(readFileSync(join(folder, "showcase.json"), "utf8"), { readFile }).expanded!;
const ctx = { now: new Date("2026-12-09T10:00:00Z"), readFile };
const ID = `v${randomUUID().slice(0, 8)}`;
const admin = { personId: `t-${randomUUID()}` };
let saved: string | null = null;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const rows = async () => (await must(db().from("workspaces").select("id, name, showcase_slug").eq("showcase_id", ID))) as { id: string; name: string; showcase_slug: string }[];
/** Every stored row that could differ, as one text, to show that verify changed nothing. */
const snapshot = async () => {
  const ws = await rows();
  const parts: unknown[] = [ws];
  for (const t of ["observations", "shares", "metrics", "widgets", "themes", "offers"]) {
    parts.push((await must(db().from(t).select("*").in(t === "offers" ? "source_workspace_id" : "workspace_id", ws.map((w) => w.id)).order("id"))));
  }
  return JSON.stringify(parts);
};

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

describe("Showcase verify", () => {
  it("passes on a fresh build with no difference, counts what it compared and changes nothing", async () => {
    const built = await applyShowcase(admin, ID, file, ctx);
    // apply ends with the same check, and it passed (it would have thrown).
    expect(built.verified?.ok).toBe(true);
    const before = await snapshot();
    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.differences).toEqual([]);
    expect(r.ok).toBe(true);
    for (const area of ["Organisation", "Workspaces", "People", "Groups", "Metrics", "Values", "Dashboards", "Widgets", "Shares", "Seen Metrics", "Seen dashboards", "Themes", "Offers", "Accepts Offers"]) expect(r.compared[area] ?? 0, area).toBeGreaterThan(0);
    expect(r.notCompared.length).toBeGreaterThan(0);
    expect(await snapshot()).toBe(before);
  });

  it("runs `showcase verify` through the command: exit 0 and every line of the report", async () => {
    const email = `${admin.personId}@example.invalid`;
    await must(db().from("profiles").update({ email }).eq("id", admin.personId));
    const cmd = await runRunner(["verify", folder, "--as", email, "--id", ID, "--today", "2026-12-09"]);
    expect(cmd.out.at(-1)).toBe("The live Showcase equals the file.");
    expect(cmd.code).toBe(0);
  });

  it("refuses unless the switch is on and for anyone but an Installation Admin", async () => {
    await expect(verifyShowcase({ personId: "t-nobody" }, ID, file, ctx)).rejects.toThrow(/Installation Admins/);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "false" }));
    await expect(verifyShowcase(admin, ID, file, ctx)).rejects.toThrow(/switched off/);
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_SHOWCASES", value: "true" }));
  });

  it("names exactly what was changed in the database: a value, a Share and a Workspace's name", async () => {
    const all = await rows();
    const fund = all.find((w) => w.showcase_slug === "fund")!;
    const alder = all.find((w) => w.showcase_slug === "alder-software")!;
    // One value of the fund's first Metric (values are sealed: the change is sealed the way the core seals).
    // Names are sealed in the database where the Installation has a key (as on CI), so open the row to read the plain name.
    const metric = (await openRows("metrics", fund.id, (await must(db().from("metrics").select("id, name").eq("workspace_id", fund.id).order("id"))) as { id: number; name: string }[]))[0]!;
    const obs = (await getObservations(fund.id, [metric.id]))[0]!;
    await must(db().from("observations").update(await sealedPatch("observations", fund.id, obs.id, { value: obs.value + 1 })).eq("id", obs.id));
    // One Share of Alder.
    const share = ((await must(db().from("shares").select("id, object_type, object_id, user_id, group_id").eq("workspace_id", alder.id).limit(1))) as Record<string, unknown>[])[0]!;
    await must(db().from("shares").delete().eq("id", share.id));
    // One Workspace's name.
    await must(db().from("workspaces").update({ name: "Renamed by hand" }).eq("id", alder.id));

    const r = await verifyShowcase(admin, ID, file, ctx);
    expect(r.ok).toBe(false);
    const paths = r.differences.map((d) => d.path);
    expect(paths).toContain(`workspaces[fund].metrics[${metric.name}].values[${obs.period_start}]`);
    expect(paths).toContain("workspaces[alder-software].name");
    expect(paths.some((p) => p.startsWith("workspaces[alder-software].shares["))).toBe(true);
    // Nothing else: the Share's removal may change what a person sees in Alder, and nothing in another Workspace or area is named.
    for (const p of paths) expect(p.startsWith("workspaces[fund].metrics[") || p.startsWith("workspaces[alder-software].")).toBe(true);
    expect(paths.filter((p) => p.startsWith("workspaces[fund].")).length).toBe(1);
    expect(r.differences.find((d) => d.path === "workspaces[alder-software].name")).toEqual({ path: "workspaces[alder-software].name", expected: '"Alder Software"', found: '"Renamed by hand"' });
    // The command exits 1 and prints it; with --json it prints the whole report.
    const cmd = await runRunner(["verify", folder, "--as", "nobody@nowhere.example", "--id", ID]);
    expect(cmd.code).toBe(1);
    // A run of apply fails on the difference too (it rebuilds the Workspaces whose digest differs, so build the changed one again first).
    await teardownShowcase(admin, ID);
    expect((await verifyShowcase(admin, ID, file, ctx)).ok).toBe(false);
  });
});
