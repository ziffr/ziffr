// Export as Pack with live things, "Who does what" and the name check, against the real database (spec 0058, #1187):
// a dashboard and a Workflow go in as templates with Positions, and nothing of any person or Group is in the file.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { checkExportNames, exportPack, exportWho, type ExportChoice, type ExportManifest } from "./pack-export";
import { checkPack } from "./pack";
import { createDashboard, placeWidget } from "./dashboards";
import { saveWorkflow } from "./workflows";
import { share } from "./sharing";
import { createGroup } from "./team";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const MANIFEST: ExportManifest = { id: "northwind/live", name: "Weekly pack", version: "1.0.0", summary: "The week.", author: "Northwind", license: "CC-BY-4.0" };

async function setUp() {
  const w = await ws("A");
  const ann = await w.person("owner", { email: "annette@quillfeather.test" }); const bo = await w.person("member", { email: "boris@vantongeren.test", slack_handle: "boriscuit" });
  const actor = w.actor(ann);
  await db().from("profiles").update({ name: "Annette Quillfeather" }).eq("id", ann);
  await db().from("profiles").update({ name: "Boris Vantongeren" }).eq("id", bo);
  const revenue = await w.metric(ann, { name: "Revenue" });
  const hidden = await w.metric(bo, { name: "Secret reserve" });
  await w.token(revenue.id, bo);
  await share(actor, "metric", revenue.id, bo, "viewer");
  await createGroup(actor, "Steering Circle");
  const dash = await createDashboard(actor, "Week");
  await placeWidget(actor, dash, { type: "metric", id: revenue.id });
  const flow = await saveWorkflow(actor, null, "Weekly close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [bo], values: "every" }, { type: "publish", lock: true }] });
  const choice: ExportChoice = { liveDashboards: [dash], liveWorkflows: [flow] };
  return { w, ann, bo, actor, revenue, hidden, choice };
}

describe("Export as Pack with live things", () => {
  it("writes Positions for who does what, and no id, name or address of anyone", async () => {
    const { ann, bo, actor, choice, w } = await setUp();
    const who = await exportWho(actor, choice);
    const boris = who.lines.find((l) => l.holders.includes("Boris Vantongeren"))!;
    expect(boris.places.join()).toContain("approves Weekly close");
    expect(boris.places.join()).toContain("submits Revenue");
    const { text } = await exportPack(actor, MANIFEST, choice, { positions: [{ line: boris.id, name: "Finance lead" }] });
    const res = checkPack(text);
    expect(res.ok ? [] : res.problems).toEqual([]);
    const pack = JSON.parse(text);
    expect(pack.positions).toEqual([{ key: "finance-lead", name: "Finance lead", people: "one" }]);
    expect(pack.contents.metrics[0]).toMatchObject({ submitters: ["finance-lead"], viewers: ["finance-lead"] });
    expect(pack.contents.workflows[0].template.steps[0].by).toEqual(["finance-lead"]);
    expect(pack.contents.dashboards).toHaveLength(1);
    for (const secret of [ann, bo, w.id, "annette@", "boris@", "boriscuit", "Annette", "Quillfeather", "Boris", "Vantongeren", "Steering"]) expect(text).not.toContain(secret);
  });

  it("holds the download until a text that names a person is changed or confirmed", async () => {
    const { actor, choice } = await setUp();
    const manifest = { ...MANIFEST, summary: "Ask Boris of the Steering Circle." };
    const hits = await checkExportNames(actor, manifest, choice);
    expect(hits.flatMap((h) => h.words).sort()).toEqual(["Boris", "Steering Circle"]);
    await expect(exportPack(actor, manifest, choice)).rejects.toThrow(/Boris/);
    const changed = await exportPack(actor, manifest, choice, { names: { texts: [{ path: hits[0].path, text: "Ask finance." }] } });
    expect(JSON.parse(changed.text).summary).toBe("Ask finance.");
    const confirmed = await exportPack(actor, manifest, choice, { names: { notPeople: ["Boris", "Steering Circle"] } });
    expect(JSON.parse(confirmed.text).summary).toBe(manifest.summary);
  });

  it("leaves out what the person may not see or change, saying so", async () => {
    const { actor, bo, w, revenue } = await setUp();
    const theirs = await createDashboard(w.actor(bo, "member"), "Bo's own");
    const { text, leftOut } = await exportPack(actor, MANIFEST, { metrics: [revenue.id], liveDashboards: [theirs] });
    expect(text).not.toContain("Bo's own");
    expect(leftOut.length).toBeGreaterThan(0);
  });

  it("finds a Slack handle stored with its @, and tells a Member only where a contact detail is", async () => {
    const { actor, ann, bo, w, revenue } = await setUp();
    await db().from("profiles").update({ slack_handle: "@annetteq" }).eq("id", ann);
    const manifest = { ...MANIFEST, summary: "Ping annetteq first." };
    const choice = { metrics: [revenue.id] };
    expect((await checkExportNames(actor, manifest, choice)).flatMap((h) => h.words)).toEqual(["annetteq"]);
    const hits = await checkExportNames(w.actor(bo, "member"), manifest, choice);
    expect(hits).toEqual([expect.objectContaining({ restricted: true, words: [], text: "" })]);
    await expect(checkExportNames(w.actor(bo, "member"), { ...MANIFEST, summary: "annetteq ".repeat(2000) }, choice)).rejects.toThrow(/cannot be made/);
  });

  it("says who a Workflow tells only to its owner", async () => {
    const { actor, bo, w } = await setUp();
    const cy = await w.person("member");
    await db().from("profiles").update({ name: "Cyrus Told" }).eq("id", cy);
    const flow = await saveWorkflow(w.actor(bo), null, "Bo's flow", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [bo], values: "every" }, { type: "checklist", kind: "info", text: "Read the plan", people: [cy], groups: [] }, { type: "publish", lock: true }] } as never);
    const theirs = await exportWho(actor, { liveWorkflows: [flow] });
    expect(theirs.lines.flatMap((l) => l.holders)).not.toContain("Cyrus Told");
    const own = await exportWho(w.actor(bo), { liveWorkflows: [flow] });
    expect(own.lines.flatMap((l) => l.holders)).toContain("Cyrus Told");
  });

  it("keeps a Tell step with its condition only", async () => {
    const { actor, bo, revenue } = await setUp();
    const flow = await saveWorkflow(actor, null, "Watch", { dueWorkingDays: 2, steps: [{ type: "tell", condition: { kind: "changed_more", share: "10" }, people: [bo], groups: [] }, { type: "publish", lock: true }] } as never);
    const { text, leftOut } = await exportPack(actor, MANIFEST, { metrics: [revenue.id], liveWorkflows: [flow] });
    expect(leftOut).toEqual([]);
    expect(JSON.parse(text).contents.workflows[0].template.steps[0]).toMatchObject({ type: "tell", condition: { kind: "changed_more", share: "10" } });
  });

  it("gives a Member the same file whether or not a name's key matches a hidden word", async () => {
    const { ann, bo, w } = await setUp();
    const metric = await w.metric(bo, { name: "Quarter close" });
    const member = w.actor(bo, "member");
    const before = await exportPack(member, MANIFEST, { metrics: [metric.id] });
    await db().from("profiles").update({ slack_handle: "quarter-close" }).eq("id", ann);
    const after = await exportPack(member, MANIFEST, { metrics: [metric.id] });
    expect(after.text).toBe(before.text);
    expect(JSON.parse(after.text).contents.metrics[0].key).toBe("item");
  });
});
