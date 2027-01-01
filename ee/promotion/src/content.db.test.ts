// Promotion (GLOSSARY: Promotion, Deck, Template, Theme, View Design, saved analysis; spec 0136, ticket #3660): each goes
// across, is changed there and comes back.
import type { Actor } from "@ziffr/core/actor";
import { ANALYSIS_NOT_INCLUDED } from "@ziffr/core/analyses-gate";
import { setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { createDashboard, placeWidget } from "@ziffr/core/dashboards";
import { db } from "@ziffr/core/db";
import { makeDeckFromDashboard } from "@ziffr/core/deck-write";
import { createMetric } from "@ziffr/core/metrics";
import { makeOffer } from "@ziffr/core/offers";
import { saveDashboardTemplate, saveTemplate } from "@ziffr/core/templates";
import { getMetrics } from "@ziffr/core/workspace-data";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { applyPromotion } from "./apply";
import { previewPromotion, undoPromotion, type PartRef } from "./index";

const hooks = { recordCreated: async () => {}, promptSubmitter: async () => {} };
const made = { people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };

async function setup() {
  const me = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id: me, name: "Owner", role: "", color: "#000", email: `${me}@example.test`, slack_handle: null }).throwOnError();
  made.people.push(me);
  const org = (await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError()).data!;
  made.organisations.push(org.id);
  const at: Actor[] = [];
  for (const name of ["Test", "Live"]) {
    const ws = (await db().from("workspaces").insert({ name: `${name} ${crypto.randomUUID()}`, organisation_id: org.id }).select("id").single().throwOnError()).data!;
    made.workspaces.push(ws.id);
    await db().from("memberships").insert({ workspace_id: ws.id, user_id: me, role: "owner" }).throwOnError();
    at.push({ workspaceId: ws.id, personId: me, role: "owner" } as Actor);
  }
  const [test, live] = at;
  return { me, test, live, to: { targetWorkspaceId: live.workspaceId } };
}

async function person(at: Actor, role: "member") {
  const id = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id, name: "Other", role: "", color: "#000", email: `${id}@example.test`, slack_handle: null }).throwOnError();
  made.people.push(id);
  await db().from("memberships").insert({ workspace_id: at.workspaceId, user_id: id, role }).throwOnError();
  return id;
}

/** Previews everything that differs and applies it. */
async function promote(test: Actor, to: { targetWorkspaceId: string }, confirmReveal?: PartRef[]) {
  const shown = await previewPromotion(test, to);
  const parts = shown.parts.filter((x) => x.status !== "same").map((x) => ({ kind: x.kind, id: x.sourceId }));
  const again = await previewPromotion(test, { ...to, parts });
  return applyPromotion(test, { ...to, parts, token: again.token, confirmReveal });
}

const boards = async (a: Actor) => (await db().from("dashboards").select("id, name, owner_id").eq("workspace_id", a.workspaceId).throwOnError()).data!;
const widgets = async (a: Actor) => (await db().from("widgets").select("id, dashboard_id, metric_ids, w").eq("workspace_id", a.workspaceId).order("id").throwOnError()).data!;

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

const rows = async (a: Actor, table: "decks" | "team_templates" | "themes" | "view_designs" | "widgets") =>
  (await db().from(table as "decks").select("*").eq("workspace_id", a.workspaceId).order("id").throwOnError()).data! as unknown as Record<string, never>[];

async function shop() {
  const at = await setup();
  const a = await createMetric(at.test, { name: "Visitors" }, hooks);
  const board = await createDashboard(at.test, "Shop");
  await placeWidget(at.test, board, { type: "spec", template: "line", metricIds: [a.id] });
  const there = async () => (await getMetrics(at.live.workspaceId)).find((m) => m.name === "Visitors")!.id;
  return { ...at, metric: a.id, board, there };
}

describe("Promotion of a Deck Ziffr made", () => {
  it("makes it reading the target's Metrics, keeps a hidden slide hidden on update, and takes it back", async () => {
    const { test, live, to, board, there } = await shop();
    const deck = await makeDeckFromDashboard(test, board);
    const first = await promote(test, to);
    let [made] = await rows(live, "decks");
    const target = await there();
    const used = () => (made.document as unknown as { slides: { metrics: number[]; hidden: boolean }[] }).slides;
    expect(made.made).toBe(true);
    expect(used().flatMap((s) => s.metrics)).toContain(target);

    const hidden = structuredClone(made.document) as unknown as { slides: { hidden: boolean }[] };
    hidden.slides[0].hidden = true;
    await db().from("decks").update({ document: hidden }).eq("id", made.id).throwOnError();
    await db().from("decks").update({ name: "Store" }).eq("id", deck).throwOnError();
    const second = await promote(test, to);
    [made] = await rows(live, "decks");
    expect(made.name).toBe("Store");
    expect(used()[0].hidden).toBe(true);

    await undoPromotion(live, second.id);
    expect((await rows(live, "decks"))[0].name).not.toBe("Store");
    // Changed since the Promotion that made it (the hidden slide), so it stays.
    expect((await undoPromotion(live, first.id)).skipped).toContain("Shop");
    expect(await rows(live, "decks")).toHaveLength(1);
  });
});

describe("What people type on a slide", () => {
  it("stays in its Workspace, and a slide only the target has goes before the about slide", async () => {
    const { test, live, to, board } = await shop();
    const deck = await makeDeckFromDashboard(test, board);
    type Slide = { id: string; type: string; headline: string | null; answers: { question: string; text: string; writtenOn: string | null }[] };
    const read = async (a: Actor) => (await rows(a, "decks"))[0].document as unknown as { slides: Slide[] };
    const write = async (a: Actor, document: object) => db().from("decks").update({ document }).eq("workspace_id", a.workspaceId).throwOnError();
    const questions = (text: string, question = "Why?") => ({ id: "sl_q", type: "questions", metrics: [], options: {}, headline: `${text} headline`, hidden: false, answers: [{ question, text, writtenOn: "2026-11-27" }] });
    const source = await read(test);
    const about = source.slides.filter((s) => s.type === "about");
    const rest = source.slides.filter((s) => s.type !== "about");
    await write(test, { ...source, slides: [...rest, questions("Test words"), ...about] });
    await promote(test, to);
    const first = await read(live);
    expect(first.slides.find((s) => s.id === "sl_q")).toMatchObject({ headline: null, answers: [{ question: "Why?", text: "", writtenOn: null }] });

    const only = { ...questions("Only here"), id: "sl_here" };
    const mine = first.slides.map((s) => (s.id === "sl_q" ? questions("Live words") : s));
    const at = mine.findIndex((s) => s.type === "about");
    mine.splice(at < 0 ? mine.length : at, 0, only as never);
    await write(live, { ...first, slides: mine });
    await db().from("decks").update({ name: "Store" }).eq("id", deck).throwOnError();
    await write(test, { ...source, slides: [...rest, questions("Newer test words"), ...about] });
    expect(JSON.stringify(await previewPromotion(test, to))).not.toContain("test words");
    await write(test, { ...source, slides: [{ ...questions("x"), id: "sl_new", answers: [] }, ...rest, questions("Newer test words"), ...about] });
    await promote(test, to);
    const after = (await read(live)).slides;
    expect(after.find((s) => s.id === "sl_q")).toMatchObject({ headline: "Live words headline", answers: [{ text: "Live words" }] });
    expect(after.map((s) => s.id)).toContain("sl_here");
    if (about.length) expect(after.at(-1)!.type).toBe("about");
  });
});

describe("Undo of a new Deck", () => {
  it("removes it when nothing changed", async () => {
    const { test, live, to, board } = await shop();
    await makeDeckFromDashboard(test, board);
    const first = await promote(test, to);
    await undoPromotion(live, first.id);
    expect(await rows(live, "decks")).toEqual([]);
  });
});

describe("Promotion of templates", () => {
  it("makes Widget, Dashboard and slide templates reading the target's Metrics and takes them back", async () => {
    const { test, live, to, board, metric, there } = await shop();
    const [widget] = await rows(test, "widgets");
    await saveTemplate(test, { widgetId: widget.id, name: "One line", description: "", labels: ["Metric"], choices: {} as never });
    await saveDashboardTemplate(test, { dashboardId: board, name: "Shop board", description: "", labels: ["Metric"] });
    const settings = JSON.stringify({ title: "Kept words" });
    await db().from("team_templates").insert({ workspace_id: test.workspaceId, owner_id: test.personId, name: "A slide", description: "", kind: "slide", view: "slide", slots: [], w: 1, h: 1, body: { shapes: [{ type: "widget", props: { metricIds: [metric], settings } }] } }).throwOnError();

    const first = await promote(test, to);
    const made = await rows(live, "team_templates");
    expect(made.map((t) => t.kind).sort()).toEqual(["dashboard", "slide", "widget"]);
    const slide = made.find((t) => t.kind === "slide")!.body as unknown as { shapes: { props: { metricIds: number[]; settings: string } }[] };
    expect(slide.shapes[0].props.metricIds).toEqual([await there()]);
    expect(JSON.parse(slide.shapes[0].props.settings)).toEqual({ title: "Kept words" });
    expect((await previewPromotion(test, to)).parts.filter((x) => x.kind === "template").map((x) => x.status)).toEqual(["same", "same", "same"]);

    await undoPromotion(live, first.id);
    expect(await rows(live, "team_templates")).toEqual([]);
  });
});

describe("Promotion of Themes, View Designs and saved analyses", () => {
  it("makes a Dashboard that uses a new View Design and Theme work, with the saved analysis, and takes all back", async () => {
    const { test, live, to, board, me, there } = await shop();
    const design = (await db().from("view_designs").insert({ workspace_id: test.workspaceId, name: "Bars", body: { name: "Bars" }, added_by: me }).select("id").single().throwOnError()).data!.id;
    const theme = (await db().from("themes").insert({ workspace_id: test.workspaceId, owner_id: me, name: "Brand", tokens: {}, slides: {} }).select("id").single().throwOnError()).data!.id;
    const [widget] = await rows(test, "widgets");
    await db().from("widgets").update({ settings: { design: { id: design } } }).eq("id", widget.id).throwOnError();
    await db().from("dashboards").update({ theme_id: theme }).eq("id", board).throwOnError();
    const saved = await createDashboard(test, "Scratch");
    const own = await placeWidget(test, saved, { type: "spec", template: "line", metricIds: (await rows(test, "widgets"))[0].metric_ids });
    const ownId = (typeof own === "number" ? own : (await rows(test, "widgets")).at(-1)!.id) as number;
    await db().from("widgets").update({ saved: true, dashboard_id: null, owner_id: me }).eq("id", ownId).throwOnError();
    await db().from("dashboards").delete().eq("id", saved).throwOnError();

    const first = await promote(test, to);
    const [designThere] = await rows(live, "view_designs");
    const [themeThere] = await rows(live, "themes");
    const boardThere = (await boards(live))[0];
    const drawn = await rows(live, "widgets");
    expect(drawn.find((w) => w.dashboard_id === boardThere.id)!.settings).toMatchObject({ design: { id: designThere.id } });
    expect(drawn.find((w) => w.dashboard_id === null)).toMatchObject({ saved: true, owner_id: me, metric_ids: [await there()] });
    expect((await db().from("dashboards").select("theme_id").eq("id", boardThere.id).single().throwOnError()).data!.theme_id).toBe(themeThere.id);

    await db().from("themes").update({ name: "Brand 2" }).eq("id", theme).throwOnError();
    const second = await promote(test, to);
    expect((await rows(live, "themes"))[0].name).toBe("Brand 2");
    await undoPromotion(live, second.id);
    expect((await rows(live, "themes"))[0].name).toBe("Brand");

    const result = await undoPromotion(live, first.id);
    expect(result.skipped).toEqual([]);
    for (const table of ["themes", "view_designs", "widgets"] as const) expect(await rows(live, table)).toEqual([]);
  });
});

describe("Promotion of a View Design that asks a question the target's plan lacks", () => {
  const size = `plan ${crypto.randomUUID().slice(0, 8)}`;
  afterEach(async () => {
    delete process.env.ZIFFR_CLOUD_KEY;
    await db().from("feature_access_sizes").delete().eq("size", size);
  });

  it("refuses a forecast mark without an analysis block", async () => {
    const { test, live, to, me } = await shop();
    const body = { format: "ziffr.view/1", name: "Ahead", kind: "analysis", slots: [{ label: "Metric", metrics: "one" }], size: { w: 6, h: 7 }, options: {}, parts: [{ mark: "text", style: "body", content: [{ show: "forecast.value" }] }] };
    await db().from("view_designs").insert({ workspace_id: test.workspaceId, name: "Ahead", body, added_by: me }).throwOnError();
    // A plan as Ziffr Cloud pushes it, without analyses.
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    await setCloudFeatureSize({ cloud: true }, { size, values: { promotion: true, analyses_basic: false, analyses_paid: false } });
    await setCloudFeatureAccount({ cloud: true }, { account: me, size, overrides: [] });
    await expect(promote(test, to)).rejects.toThrow(ANALYSIS_NOT_INCLUDED);
    expect(await rows(live, "view_designs")).toEqual([]);
  });
});

describe("The preview's Offered Metric warning", () => {
  it("is on a Widget's Dashboard and on a Deck that show one the target has no Offer of", async () => {
    const { test, live, to, board } = await shop();
    await makeDeckFromDashboard(test, board);
    const theirs = await createMetric(live, { name: "Salaries" }, hooks);
    await db().from("workspaces").update({ accepts_offers: true }).eq("id", test.workspaceId).throwOnError();
    await makeOffer(live, { metricId: theirs.id, targetWorkspaceId: test.workspaceId });
    await db().from("widgets").update({ metric_ids: [theirs.id] }).eq("workspace_id", test.workspaceId).throwOnError();
    const [deck] = await rows(test, "decks");
    const document = deck.document as unknown as { slides: { metrics: number[] }[] };
    for (const slide of document.slides) slide.metrics = slide.metrics.map(() => theirs.id);
    await db().from("decks").update({ document }).eq("workspace_id", test.workspaceId).throwOnError();
    const shown = (await previewPromotion(test, to)).parts.filter((x) => x.kind === "dashboard" || x.kind === "deck");
    expect(shown.map((x) => [x.kind, x.warnings.some((w) => w.includes("Offer"))]).sort()).toEqual([["dashboard", true], ["deck", true]]);
  });
});
