// Fill Spots and the Filled Copy against the real database (spec 0118, ticket 6; GLOSSARY: Fill Spot, Filled Copy): only
// Metrics the uploader may see, held and unapproved values never, and nobody else's file.
import { unzipSync, strFromU8 } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { barChart, chart, chartFrame, deck, paragraph, run, series, textBox } from "@ziffr/core/test/pptx-deck";
import { reencryptionJob } from "@ziffr/core/workspace-key-job";
import { forgetWorkspaceKey, isSealed } from "@ziffr/core/workspace-keys";
import { getFillSpots, listOwnPowerpointPlaces, mappingScreen, saveFillSpots, type FillSpot } from "./fill-spots";
import { checkFilledCopy, downloadFilledCopy, previewFigures } from "./filled-copy";
import { replaceOwnPowerpoint } from "./new-version";
import { uploadOwnPowerpoint } from "./own-powerpoint";

const FILE = deck(textBox(2, paragraph(run("Revenue 41 in October 2026"))) + chartFrame(3, "c1"), {
  charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]))) }],
});
const NOVEMBER = { span: "month", start: "2026-11-01" };

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 80).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
}, 120_000);

async function setup() {
  const w = await workspace("Filled Copies");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const owner = await w.person("owner");
  const personId = await w.person("member");
  const me = w.actor(personId, "member");
  const metric = await w.metric(owner);
  await w.share(metric.id, personId);
  for (const [period, v] of [["2026-09-01", 70], ["2026-10-01", 80], ["2026-11-01", 100]] as const) await w.value(metric.id, period, v);
  const id = await uploadOwnPowerpoint(me, { name: "Board.pptx", bytes: FILE });
  return { w, owner, personId, me, metric, id };
}

/** Maps the number, the date word and the chart to one Metric. */
async function spotsFor(me: Parameters<typeof listOwnPowerpointPlaces>[0], id: string, metric: number): Promise<FillSpot[]> {
  const [slide] = await listOwnPowerpointPlaces(me, id);
  return slide.places.map((p): FillSpot => {
    if (p.holds === "chart") return { holds: "chart", ref: p.ref, series: p.series.map((s) => ({ index: s.index, metric })) };
    return p.holds === "number" ? { holds: "number", ref: p.ref, metric, rule: "chosen" } : { holds: "period", ref: p.ref, rule: "chosen" };
  });
}
const slideText = (file: Uint8Array) => [...strFromU8(unzipSync(file)["ppt/slides/slide1.xml"]).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join("");

describe("a Filled Copy", () => {
  it("has the figures the person sees, and is recorded without names or values", async () => {
    const { w, me, metric, id } = await setup();
    await saveFillSpots(me, id, await spotsFor(me, id, metric.id));
    const [stored] = (await db().from("own_powerpoints").select("spots").eq("id", id).throwOnError()).data!;
    expect(isSealed(stored.spots)).toBe(true);
    const copy = await downloadFilledCopy(me, id, NOVEMBER);
    expect(slideText(copy.file)).toBe("Revenue 100 in November 2026");
    expect(copy.lines.find((l) => l.old === "Series 1 (Jan: 1, Feb: 2, Mar: 3)")?.new).toBe("Series 1 (Sep: 70, Oct: 80, Nov: 100)");
    const events = (await db().from("audit_events").select("object_name").eq("workspace_id", w.id).eq("kind", "own_powerpoint.downloaded").throwOnError()).data!;
    expect(events).toEqual([{ object_name: null }]);
  });

  it("lists what stays as typed and why, beside what changes", async () => {
    const { me, metric, id } = await setup();
    await saveFillSpots(me, id, (await spotsFor(me, id, metric.id)).filter((s) => s.holds === "number"));
    const check = await checkFilledCopy(me, id, NOVEMBER);
    expect(check.lines.map((l) => l.new)).toEqual(["100"]);
    expect(check.kept.map((k) => k.why)).toEqual(expect.arrayContaining(["You chose no Period Rule for it.", "You chose no Metric for this chart."]));
    expect(check.kept.find((k) => k.old === "October 2026")).toBeDefined();
    expect(check.keptMore).toBe(0);
    // A screen asked for twice at once, as a browser may do.
    const twice = await Promise.all([checkFilledCopy(me, id, NOVEMBER), checkFilledCopy(me, id, NOVEMBER)]);
    expect(twice[0]).toEqual(twice[1]);
  });

  it("lets one person hold one slot only, so their checks never keep another person out", async () => {
    const mine = await setup();
    const theirs = await setup();
    const [first, second, other] = await Promise.allSettled([
      checkFilledCopy(mine.me, mine.id, NOVEMBER),
      checkFilledCopy(mine.me, mine.id, { span: "month", start: "2026-10-01" }),
      checkFilledCopy(theirs.me, theirs.id, NOVEMBER),
    ]);
    expect([first.status, second.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((first.status === "rejected" ? first : (second as PromiseRejectedResult)).reason)).toContain("still being read");
    expect(other.status).toBe("fulfilled");
  });

  it("never has a value that waits for approval or is not final", async () => {
    const { w, me, metric, id } = await setup();
    await saveFillSpots(me, id, await spotsFor(me, id, metric.id));
    for (const state of [{ state: "approval" }, { state: "submitted", so_far: true }]) {
      await db().from("period_states").delete().eq("metric_id", metric.id).throwOnError();
      await db().from("period_states").insert({ workspace_id: w.id, metric_id: metric.id, period_start: "2026-11-01", ...state }).throwOnError();
      const copy = await downloadFilledCopy(me, id, NOVEMBER);
      expect(slideText(copy.file)).toBe("Revenue n/a in November 2026");
      expect(copy.lines[0]).toMatchObject({ new: "n/a", noValue: true });
      expect(JSON.stringify(copy.lines)).not.toContain("100");
    }
  });

  it("previews the figures at the latest period with a value, only for Metrics the person sees", async () => {
    const { w, owner, me, metric } = await setup();
    const hidden = await w.metric(owner, { name: "Secret" });
    await w.value(hidden.id, "2026-11-01", 4242);
    const previews = await previewFigures(me, [metric.id, hidden.id]);
    expect(Object.keys(previews)).toEqual([String(metric.id)]);
    expect(previews[metric.id]).toMatchObject({ chosen: 100, before: 80, "change-before:difference": 20, "change-before:percent": 25 });
    await expect(previewFigures(me, ["1"])).rejects.toThrow("again");
  });

  it("has nothing of a Metric the person does not see, or no longer sees", async () => {
    const { w, owner, personId, me, metric, id } = await setup();
    const hidden = await w.metric(owner, { name: "Secret" });
    await w.value(hidden.id, "2026-11-01", 4242);
    await expect(saveFillSpots(me, id, await spotsFor(me, id, hidden.id))).rejects.toThrow("you can see");
    await saveFillSpots(me, id, await spotsFor(me, id, metric.id));
    await w.unshare(metric.id, personId);
    const after = await getFillSpots(me, id);
    expect(after[0]).toMatchObject({ metric: null });
    // The mapping screen is sent neither its id, its name nor the chart's figures.
    const screen = await mappingScreen(me, id);
    expect(screen.metrics).toEqual([]);
    expect(screen.slides[0].places.map((x) => x.holds === "number" && x.spot?.metric)).toContain(null);
    expect(JSON.stringify(screen)).not.toContain(`"metric":${metric.id}`);
    expect(screen.slides[0].places.find((x) => x.holds === "chart")).not.toHaveProperty("categories");
    // Saving what was read keeps the places, and still shows and fills nothing.
    await saveFillSpots(me, id, after);
    const copy = await downloadFilledCopy(me, id, NOVEMBER);
    expect(slideText(copy.file)).toBe("Revenue n/a in November 2026");
    expect(copy.lines.filter((l) => l.noValue)).toHaveLength(2);
    expect(JSON.stringify(copy.lines)).not.toMatch(/100|80|70/);
  });

  it("is the uploader's alone, takes no made-up place, and a file with other words keeps none of the choices", async () => {
    const { w, me, metric, id } = await setup();
    const spots = await spotsFor(me, id, metric.id);
    await saveFillSpots(me, id, spots);
    const other = w.actor(await w.person("owner"), "owner");
    for (const call of [() => listOwnPowerpointPlaces(other, id), () => mappingScreen(other, id), () => getFillSpots(other, id), () => saveFillSpots(other, id, spots), () => checkFilledCopy(other, id, NOVEMBER), () => downloadFilledCopy(other, id, NOVEMBER)]) {
      await expect(call()).rejects.toThrow("not there");
    }
    const guest = w.actor(await w.person("guest"), "guest");
    await expect(downloadFilledCopy(guest, id, NOVEMBER)).rejects.toThrow(Forbidden);
    await expect(saveFillSpots(me, id, [{ ...spots[0], ref: { ...spots[0].ref, shape: "99" } }])).rejects.toThrow("do not fit");
    await expect(checkFilledCopy(me, id, { span: "month", start: "2026-11-02" })).rejects.toThrow("period");
    // The sealing job takes the choices along with the file.
    await db().from("own_powerpoints").update({ spots: JSON.stringify(spots) }).eq("id", id).throwOnError();
    await reencryptionJob({ only: [w.id] });
    const [stored] = (await db().from("own_powerpoints").select("spots").eq("id", id).throwOnError()).data!;
    expect(isSealed(stored.spots)).toBe(true);
    await replaceOwnPowerpoint(me, id, { name: "Board.pptx", bytes: deck(textBox(2, paragraph(run("Costs 5")))) });
    expect(await getFillSpots(me, id)).toEqual([]);
  });
});
