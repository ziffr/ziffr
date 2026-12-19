// The Goal tile's Not applicable (spec 0122; GLOSSARY: Rating, Goal tile), against the database: the series leave the answer out, so the canvas data says it in
// `goals[id].na`, only for a Rating the viewer sees, and only while it is the latest answer.
import { afterEach, describe, expect, it } from "vitest";
import { getCanvasData } from "./access";
import { createMetric } from "./metrics";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); }, 120_000);
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };

describe("a Rating whose latest answer is Not applicable", () => {
  it("is flagged for a viewer who sees it, not for one who does not, and not once a Step follows", async () => {
    const w = await workspace("Goal tile NA");
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const sara = await w.person("owner"); const ben = await w.person("member");
    const owner = w.actor(sara);
    const na = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
    const answered = await createMetric(owner, { name: "Energy", kind: "rating", scalePreset: "1-5" } as never, effects);
    await w.value(na.id, "2026-10-01", 3);
    await w.value(na.id, "2026-11-01", -1);
    await w.value(answered.id, "2026-10-01", -1);
    await w.value(answered.id, "2026-11-01", 4);
    await w.share(answered.id, ben);

    const mine = await getCanvasData(w.id, sara);
    expect(mine.goals?.[na.id]).toMatchObject({ na: true, period: "2026-11-01" });
    expect(mine.goals?.[answered.id]?.na).toBeUndefined();
    expect(mine.series[na.slug]?.some((p) => p.value === -1)).toBe(false);

    const his = await getCanvasData(w.id, ben);
    expect(his.goals?.[na.id]).toBeUndefined();
    expect(JSON.stringify(his)).not.toContain('"na":true');
  });
});
