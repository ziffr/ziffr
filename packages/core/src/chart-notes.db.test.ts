// The notes a line or columns Widget marks its points with (spec 0064; GLOSSARY: Value Note): only what the viewer may
// see, no ids of people, and nothing of them in a View Link or a Snapshot.
import { afterEach, describe, expect, it } from "vitest";
import { chartNotes } from "./chart-notes";
import { createDashboard, placeWidget } from "./dashboards";
import { takeSnapshot, openSnapshot, showSnapshot } from "./snapshots";
import { submitValue } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { periodValueNotes, writeValueNote } from "./value-notes";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const P = "2026-03-01";
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** Sara owns a Metric; Ann sends its values, Ben sees it, Cleo does not. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ann = await w.person("member"); const ben = await w.person("member"); const cleo = await w.person("member");
  const m = await w.metric(sara);
  await w.share(m.id, ann); await w.share(m.id, ben);
  const code = await w.token(m.id, ann);
  const as = (p: string) => w.actor(p, p === sara ? "owner" : "member");
  await submitValue({ source: "api", sender: code, text: "45", value: { value: 45 }, period: P, workspaceId: w.id });
  await writeValueNote(as(sara), { metricId: m.id, period: P, words: "Two fairs in March." });
  return { w, sara, ann, ben, cleo, m, as };
}

describe("chart notes", () => {
  it("gives the note to whoever sees the Metric, without ids of people, and nothing to anyone else", async () => {
    const s = await setup();
    const ask = [{ metricId: s.m.id, periods: [P, "2026-04-01"] }];
    const seen = await chartNotes(s.as(s.ben), ask);
    expect(Object.keys(seen[s.m.id]!)).toEqual([P]);
    expect(seen[s.m.id]![P]).toEqual({ note: expect.objectContaining({ words: "Two fairs in March." }), more: 0 });
    for (const id of [s.sara, s.ann, s.ben]) expect(JSON.stringify(seen)).not.toContain(id);
    expect(await chartNotes(s.as(s.cleo), ask)).toEqual({});
  });

  it("offers adding a note only to those who may write one on the period", async () => {
    const s = await setup();
    const may = async (p: string) => (await periodValueNotes(s.as(p), s.m.id, P))?.mayWrite === true;
    expect([await may(s.sara), await may(s.ann), await may(s.ben), await may(s.cleo)]).toEqual([true, true, false, false]);
    await expect(writeValueNote(s.as(s.ben), { metricId: s.m.id, period: P, words: "From a reply" })).rejects.toThrow();
  });

  it("puts no note into a View Link without Show notes, and keeps it in a Snapshot of a line Widget", async () => {
    const s = await setup();
    const owner = s.as(s.sara);
    const dash = await createDashboard(owner, "Fairs");
    await placeWidget(owner, dash, { type: "spec", template: "line", metricIds: [s.m.id] });
    const id = await takeSnapshot(owner, dash, { kind: "month", start: P }, { today: "2026-12-10" });
    await showSnapshot(owner, id);
    for (const frozen of [false, true]) {
      const token = await createViewLink(owner, "dashboard", dash, { label: "Link", expires: inDays(10), frozen, showNames: true });
      const view = await openViewLink(token);
      expect(view).toBeTruthy();
      expect(JSON.stringify(view)).not.toContain("Two fairs");
    }
    // A Snapshot keeps the Value Notes of what it shows (spec 0064).
    expect(JSON.stringify(await openSnapshot(owner, id))).toContain("Two fairs");
  });
});
