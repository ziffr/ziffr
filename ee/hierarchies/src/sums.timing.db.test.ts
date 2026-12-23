// The performance budgets of the stored sums (spec 0131; GLOSSARY: Hierarchy, Hierarchy Number), on the tree of the
// large-Workspace seed: 1,000 items on 12 levels, 4 numbers, 3 years of weekly values. Skipped unless ZIFFR_TIMING is set:
//   ZIFFR_TIMING=1 pnpm --filter @ziffr/core exec vitest run --config vitest.db.config.ts ../../ee/hierarchies/src/sums.timing.db.test.ts
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { createHierarchy, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess } from "./numbers";
import { runHierarchySums } from "./sums";
import { getItemTable } from "./table";

const ON = Boolean(process.env.ZIFFR_TIMING);
const ITEMS = 1000;
const LEVELS = 12;
const WEEKS = Number(process.env.ZIFFR_TIMING_WEEKS ?? 156);
const NUMBERS = ["Revenue", "Orders", "Visits", "Complaints"];
/** The clock's pause before the job is called again: part of how long a change waits. */
const PAUSE_MS = 5_000;

/** The Monday `back` weeks before 2026-12-07, so that two runs seed the same periods. */
const monday = (back: number) => new Date(Date.UTC(2026, 11, 7) - back * 7 * 86_400_000).toISOString().slice(0, 10);
/** As in the large-Workspace seed: one chain of 12, the rest hanging under it in turn. */
const parentOf = (i: number) => (i < LEVELS ? i - 1 : Math.floor((i - LEVELS) / 8) % (LEVELS - 1));

const done: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const f of done) await f(); }, 600_000);

async function workEverythingOff(): Promise<{ ms: number; sums: number }> {
  const start = Date.now();
  let sums = 0;
  for (;;) {
    const run = await runHierarchySums();
    expect(run.failed).toBe(0);
    sums += run.sums;
    if (!run.ran) return { ms: Date.now() - start, sums };
  }
}

describe.runIf(ON)("stored sums, the budgets", () => {
  it("one changed value reaches the top within 10 s, a file of 4,000 values within 2 min", async () => {
    const ws = await workspace("sums-timing");
    done.push(ws.cleanup);
    const owner = ws.actor(await ws.person("owner"), "owner");
    const name = (i: number) => (i === 0 ? "Group" : `Item ${i}`);
    const file = ["Item,Parent,Owner email", ...Array.from({ length: ITEMS }, (_, i) => `${name(i)},${i ? name(parentOf(i)) : ""},`)].join("\n");
    const tree = { name: "Timing", from: "2023-01", file };
    const hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
    for (const n of NUMBERS) await attachNumber(owner, { hierarchyId: hierarchy, name: n, rule: "added_up", period: "week" });

    const cells: { id: number; hierarchy_item_id: string }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await db().from("metrics").select("id, hierarchy_item_id").eq("workspace_id", ws.id).not("hierarchy_item_id", "is", null).order("id").range(from, from + 999).throwOnError();
      cells.push(...(data as typeof cells));
      if (data!.length < 1000) break;
    }
    const uppers = new Set<string>();
    const { data: places } = await db().from("hierarchy_memberships").select("item_id, parent_id").eq("workspace_id", ws.id).not("parent_id", "is", null).limit(ITEMS).throwOnError();
    for (const p of places as { parent_id: string }[]) uppers.add(p.parent_id);
    const leaves = cells.filter((c) => !uppers.has(c.hierarchy_item_id)).map((c) => c.id);

    const insert = async (values: { metric_id: number; period_start: string; value: number }[]) => {
      for (let at = 0; at < values.length; at += 1000) {
        await db().from("observations").insert(values.slice(at, at + 1000).map((v) => ({ ...v, workspace_id: ws.id, submitter_id: owner.personId, source: "api" }))).throwOnError();
      }
    };
    for (let w = 0; w < WEEKS; w++) await insert(leaves.map((id) => ({ metric_id: id, period_start: monday(w), value: 100 + (id % 37) })));
    // The history is only weight for the reads; what is timed is what changes after it.
    await db().from("hierarchy_sum_marks").delete().eq("workspace_id", ws.id).throwOnError();
    // The moves of the set-up (every item placed once) are worked off here, not in the timed runs.
    const setUp = await workEverythingOff();

    // The end of the chain of 12: the longest way to the top.
    const above = new Map((places as { item_id: string; parent_id: string }[]).map((p) => [p.item_id, p.parent_id]));
    const depth = (item: string): number => (above.has(item) ? 1 + depth(above.get(item)!) : 0);
    const deep = cells.filter((c) => !uppers.has(c.hierarchy_item_id)).reduce((a, b) => (depth(b.hierarchy_item_id) > depth(a.hierarchy_item_id) ? b : a)).id;
    await insert([{ metric_id: deep, period_start: monday(0), value: 1 }]);
    const one = await workEverythingOff();

    const file4000 = Array.from({ length: 4000 }, (_, i) => ({ metric_id: leaves[i % leaves.length], period_start: monday(Math.floor(i / leaves.length)), value: 7 }));
    await insert(file4000);
    const many = await workEverythingOff();

    console.log(`stored sums: ${cells.length} cells, ${WEEKS} weeks; one value ${one.ms} ms (${one.sums} sums), 4,000 values ${many.ms} ms (${many.sums} sums), set-up ${setUp.ms} ms (${setUp.sums} sums) (plus up to ${PAUSE_MS} ms until the clock calls)`);
    // Opening an item's table: the top (the most below it), the middle and the bottom of the chain, for an Admin with
    // access on everything and for a Member with the same access.
    const { data: items } = await db().from("hierarchy_memberships").select("item_id, parent_id").eq("workspace_id", ws.id).is("parent_id", null).single().throwOnError();
    const top = (items as { item_id: string }).item_id;
    const member = ws.actor(await ws.person("member"), "member");
    await giveItemAccess(owner, { itemId: top, personId: owner.personId });
    await giveItemAccess(owner, { itemId: top, personId: member.personId });
    const chain = [cells.find((c) => c.id === deep)!.hierarchy_item_id];
    while (above.has(chain[0])) chain.unshift(above.get(chain[0])!);
    const opened: number[] = [];
    for (const who of [owner, member]) {
      for (const itemId of [top, chain[5], chain[chain.length - 1]]) {
        const start = Date.now();
        const table = await getItemTable(who, { itemId, period: monday(0) });
        opened.push(Date.now() - start);
        expect(table.item.name).not.toBe("");
      }
    }
    console.log(`item table at ${ITEMS} items (top, middle, bottom; Admin then Member): ${opened.join(", ")} ms`);
    expect(Math.max(...opened)).toBeLessThan(500);

    expect(one.sums).toBe(LEVELS - 1);
    expect(many.sums).toBeGreaterThan(0);
    expect(one.ms + PAUSE_MS).toBeLessThan(10_000);
    expect(many.ms + PAUSE_MS).toBeLessThan(120_000);
  }, 900_000);
});
