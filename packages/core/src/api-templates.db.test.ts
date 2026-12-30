// Templates as files for programs (spec 0142), against the real database: each kind written and read back, the creator's
// own changed in place with its history kept, another person's never, and the scopes and roles.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { deleteTemplateWithKey, getTemplateFileWithKey, listTemplateFilesWithKey, renameTemplateWithKey, saveTemplateFileWithKey } from "./api-templates";
import { placeWidget } from "./dashboards";
import { addViewDesign } from "./view-designs";
import { db } from "./db";
import { offeredIdsOf, OFFERS_STAY_MESSAGE } from "./template-offered";
import { saveTemplate } from "./templates";
import { must, offeredSetup } from "./test/offered-fixtures";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const member = await w.person("member");
  const key = async (id: string, role: "owner" | "member", scopes: Scope[]) =>
    (await actorForKey((await createAccessKey(w.actor(id, role), { name: "Assistant", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, owner, member, key };
}

const dashboard = { format: "ziffr.dashboard-template/1", name: "Weekly", slots: [{ label: "Revenue" }], widgets: [{ view: "number", slots: [0], title: "Money", x: 0, y: 0, w: 4, h: 4 }] };
const widget = { format: "ziffr.widget-template/1", name: "One number", slots: [{ label: "Metric" }], widget: { view: "number", slots: [0], w: 4, h: 4 } };
const deck = { format: "ziffr.deck-template/1", name: "Review", slots: [{ label: "Revenue" }], slides: [{ shapes: [{ shape: "widget", view: "number", slots: [0], x: 0, y: 0, w: 400, h: 300 }] }] };
const workflow = { format: "ziffr.workflow-template/1", name: "Sign off", dueWorkingDays: 3, steps: [{ type: "approve", approvers: 1 }] };

describe("Templates through a key", () => {
  it("adds each kind from its file and reads it back", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "dashboards:write", "metrics:read", "workflows:write"]);
    for (const [family, file] of [["dashboards", dashboard], ["dashboards", widget], ["dashboards", deck], ["workflows", workflow]] as const) {
      const made = await saveTemplateFileWithKey(k, family, file);
      expect(made.created).toBe(true);
      const read = (await getTemplateFileWithKey(k, family, made.id))!;
      expect(read.file).toMatchObject({ format: file.format, name: file.name });
      expect(await saveTemplateFileWithKey(k, family, read.file)).toMatchObject({ id: made.id, created: false });
    }
    expect((await listTemplateFilesWithKey(k, "dashboards")).map((t) => t.kind).sort()).toEqual(["dashboard", "deck", "widget"]);
    expect((await listTemplateFilesWithKey(k, "workflows")).map((t) => t.name)).toEqual(["Sign off"]);
  });

  it("carries a Slide Element of a Deck Template through the file", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "dashboards:write", "metrics:read"]);
    const element = { kind: "figure", label: "Revenue" };
    const made = await saveTemplateFileWithKey(k, "dashboards", { ...deck, format: "ziffr.deck-template/2", name: "Designed", slides: [{ shapes: [{ shape: "element", slots: [0], x: 0, y: 0, w: 400, h: 300, element }] }] });
    const read = (await getTemplateFileWithKey(k, "dashboards", made.id))!;
    expect((read.file as { slides: { shapes: unknown[] }[] }).slides[0]!.shapes[0]).toMatchObject({ shape: "element", element });
  });

  it("changes only the creator's own, keeps the history and writes the Audit Log", async () => {
    const { w, owner, member, key } = await setup();
    const scopes: Scope[] = ["dashboards:read", "dashboards:write"];
    const theirs = await saveTemplateFileWithKey(await key(member, "member", scopes), "dashboards", dashboard);
    const k = await key(owner, "owner", scopes);
    const mine = await saveTemplateFileWithKey(k, "dashboards", { ...dashboard, description: "Mine" });
    expect(mine.id).not.toBe(theirs.id);
    expect(await saveTemplateFileWithKey(k, "dashboards", { ...dashboard, name: "weekly", description: "Again" })).toMatchObject({ id: mine.id, created: false });
    const { count } = await db().from("versions").select("id", { count: "exact", head: true }).eq("object_type", "template").eq("object_id", mine.id);
    expect(count).toBe(2);
    const { data } = await db().from("team_templates").select("description").eq("id", theirs.id).single();
    expect(data!.description).toBe("");
    expect((await auditRowsOf(w.id, "template.")).map((r) => r.kind)).toEqual(expect.arrayContaining(["template.added", "template.changed"]));
  });

  it("renames and deletes only the creator's own, in its own family", async () => {
    const { w, owner, member, key } = await setup();
    const scopes: Scope[] = ["dashboards:read", "dashboards:write", "workflows:write"];
    const theirs = await saveTemplateFileWithKey(await key(member, "member", scopes), "dashboards", dashboard);
    const k = await key(owner, "owner", scopes);
    const mine = await saveTemplateFileWithKey(k, "dashboards", dashboard);
    await expect(renameTemplateWithKey(k, "dashboards", theirs.id, { name: "Taken" })).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteTemplateWithKey(k, "dashboards", theirs.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteTemplateWithKey(k, "workflows", mine.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(deleteTemplateWithKey(await key(owner, "owner", ["dashboards:read"]), "dashboards", mine.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(renameTemplateWithKey(k, "dashboards", mine.id, {})).rejects.toBeInstanceOf(Refused);
    expect(await renameTemplateWithKey(k, "dashboards", mine.id, { name: "Monthly" })).toMatchObject({ id: mine.id, created: false });
    expect((await getTemplateFileWithKey(k, "dashboards", mine.id))!.file).toMatchObject({ name: "Monthly" });
    await deleteTemplateWithKey(k, "dashboards", mine.id);
    expect(await getTemplateFileWithKey(k, "dashboards", mine.id)).toBeNull();
    expect((await auditRowsOf(w.id, "template.")).map((r) => r.kind)).toContain("template.deleted");
  });

  it("is refused without the scope, to a Guest and in the wrong family", async () => {
    const { owner, key } = await setup();
    const reader = await key(owner, "owner", ["dashboards:read"]);
    await expect(saveTemplateFileWithKey(reader, "dashboards", dashboard)).rejects.toBeInstanceOf(Forbidden);
    await expect(saveTemplateFileWithKey(reader, "workflows", workflow)).rejects.toBeInstanceOf(Forbidden);
    const k = await key(owner, "owner", ["dashboards:read", "dashboards:write"]);
    await expect(saveTemplateFileWithKey(k, "dashboards", workflow)).rejects.toBeInstanceOf(Refused);
    await expect(listTemplateFilesWithKey({ ...k, role: "guest" }, "dashboards")).rejects.toBeInstanceOf(Forbidden);
    await expect(saveTemplateFileWithKey({ ...k, role: "guest" }, "dashboards", dashboard)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses files that are not template files, or that name entries of a Starter Kit", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "dashboards:write"]);
    for (const bad of [{ name: "x" }, { ...dashboard, slots: [{ label: "Revenue", suggests: "revenue" }] }, { ...dashboard, widgets: [{ view: "design", slots: [0], x: 0, y: 0, w: 4, h: 4, settings: { design: "big" } }] }, { ...deck, theme: "house" }, { ...dashboard, widgets: [] , extra: 1 }]) {
      await expect(saveTemplateFileWithKey(k, "dashboards", bad)).rejects.toBeInstanceOf(Refused);
    }
    expect(await listTemplateFilesWithKey(k, "dashboards")).toEqual([]);
  });
});

describe("a View Design inside a template file", () => {
  const design = { format: "ziffr.view/1", name: "Plain number", kind: "metric", slots: [{ label: "Metric", metrics: "one" }], size: { w: 4, h: 4 }, parts: [{ mark: "text", content: ["Hello"] }] };
  const withDesign = (d: unknown) => ({ ...widget, widget: { view: "design", slots: [0], w: 4, h: 4, settings: { design: d } } });

  it("is accepted from a Member only when the Workspace or the replaced Template has it", async () => {
    const { w, owner, member, key } = await setup();
    const scopes: Scope[] = ["dashboards:read", "dashboards:write"];
    const m = await key(member, "member", scopes);
    await expect(saveTemplateFileWithKey(m, "dashboards", withDesign(design))).rejects.toBeInstanceOf(Forbidden);
    const full = await key(owner, "owner", [...scopes, "workspace:write"]);
    await expect(saveTemplateFileWithKey(await key(owner, "owner", scopes), "dashboards", withDesign(design))).rejects.toBeInstanceOf(Forbidden);
    await saveTemplateFileWithKey(full, "dashboards", withDesign(design));
    expect((await auditRowsOf(w.id, "template.design_added")).length).toBe(1);
    // The same design again, in the Owner's own Template, needs no more than writing does.
    expect(await saveTemplateFileWithKey(await key(owner, "owner", scopes), "dashboards", withDesign(design))).toMatchObject({ created: false });
    await addViewDesign(w.actor(owner, "owner"), JSON.stringify(design));
    expect(await saveTemplateFileWithKey(m, "dashboards", withDesign(design))).toMatchObject({ created: true });
  });
});

describe("a Template made from an offered number", () => {
  it("keeps its mark when replaced, and is neither listed nor read once the Offer no longer reaches beyond members", async () => {
    await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); });
    const s = await offeredSetup(cleanups);
    await s.offer();
    const beyond = (on: boolean) => must(db().from("offers").update({ beyond_members: on }).eq("metric_id", s.metric.id));
    await beyond(true);
    const w = await placeWidget(s.mine, s.board, { type: "spec", template: "number", metricIds: [s.metric.id], settings: {} });
    const id = await saveTemplate(s.mine, { widgetId: w, name: "One", description: "", labels: [], choices: {} });
    const k = (await actorForKey((await createAccessKey(s.mine, { name: "Assistant", scopes: ["dashboards:read", "dashboards:write"], expiresOn: inDays(30) })).secret)) as KeyActor;
    const read = (await getTemplateFileWithKey(k, "dashboards", id))!;
    expect(await saveTemplateFileWithKey(k, "dashboards", read.file)).toMatchObject({ id, created: false });
    const row = await must(db().from("team_templates").select("body").eq("id", id).single());
    expect(offeredIdsOf(row!.body)).toEqual([s.metric.id]);
    await beyond(false);
    await expect(getTemplateFileWithKey(k, "dashboards", id)).rejects.toThrow(OFFERS_STAY_MESSAGE);
    expect(await listTemplateFilesWithKey(k, "dashboards")).toEqual([]);
  });
});
