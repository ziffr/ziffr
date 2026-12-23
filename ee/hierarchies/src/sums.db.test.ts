// Stored sums against the database (GLOSSARY: Hierarchy, Hierarchy Number; spec 0131): right after a value, a Correction,
// a rejection and a move; shown only to someone who sees every part; never shown while uncertain; sealed, no history.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { submitValue } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { addItem, createHierarchy, getHierarchy, moveItem, previewHierarchy } from "./hierarchies";
import { attachNumber, giveItemAccess } from "./numbers";
import { getSums, runHierarchySums } from "./sums";

// Lets a test act right after the job has first asked which periods are condensed (read inside the core, past the spy below).
const condensing = vi.hoisted(() => ({ after: null as null | (() => Promise<void>) }));
vi.mock("@ziffr/core/condensed-values", async (original) => {
  const real = await original<typeof import("@ziffr/core/condensed-values")>();
  return { ...real, condensedSpans: async (...args: Parameters<typeof real.condensedSpans>) => {
    const spans = await real.condensedSpans(...args);
    const run = condensing.after;
    condensing.after = null;
    await run?.();
    return spans;
  } };
});

// Lets a test act right after the code under test has read a table, to stand in for someone else's change in between.
const spy = vi.hoisted(() => ({ reads: [] as string[], after: null as null | { table: string; run: () => Promise<void> } }));
vi.mock("@ziffr/core/db", async (original) => {
  const real = await original<{ db: () => Record<string, unknown> }>();
  type Builder = { then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise<unknown> };
  const watch = (builder: object, table: string): object => new Proxy(builder, {
    get(target, key) {
      const own = Reflect.get(target, key) as unknown;
      if (key === "then") return (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => (target as Builder).then(async (answer: unknown) => {
        spy.reads.push(`done ${table}`);
        const hook = spy.after?.table === table ? spy.after : null;
        if (hook) { spy.after = null; await hook.run(); }
        return answer;
      }, undefined).then(ok, no);
      if (typeof own !== "function") return own;
      return (...args: unknown[]) => {
        if (key === "select") spy.reads.push(`ask ${table}`);
        const next = own.apply(target, args) as unknown;
        return next && typeof next === "object" && "then" in next ? watch(next, table) : next;
      };
    },
  });
  return { ...real, db: () => new Proxy(real.db(), {
    get(target, key) {
      if (key === "from") return (table: string) => watch((target.from as (t: string) => object).call(target, table), table);
      const own = Reflect.get(target, key) as unknown;
      return typeof own === "function" ? own.bind(target) : own;
    },
  }) };
});

type Ws = Awaited<ReturnType<typeof workspace>>;
let ws: Ws, owner: Actor, member: Actor, hierarchy: string, sales: string;
const items = new Map<string, string>();
const MARCH = "2026-03-01";
const APRIL = "2026-04-01";

beforeAll(async () => {
  ws = await workspace("hierarchy-sums");
  owner = ws.actor(await ws.person("owner"), "owner");
  member = ws.actor(await ws.person("member"), "member");
  const tree = { name: "Sales", from: "2026-01", file: "Item,Parent,Owner email\nGroup,,\nDACH,Group,\nNordics,Group,\nGermany,DACH,\nAustria,DACH,\nSweden,Nordics,\n" };
  hierarchy = (await createHierarchy(owner, { ...tree, previewKey: (await previewHierarchy(owner, tree)).previewKey })).id;
  for (const i of (await getHierarchy(owner, hierarchy)).items) items.set(i.name, i.id);
  sales = (await attachNumber(owner, { hierarchyId: hierarchy, name: "Revenue", rule: "added_up", period: "month" })).id;
  await giveItemAccess(owner, { itemId: items.get("Group"), personId: owner.personId });
});
afterAll(async () => {
  spy.after = null;
  await ws.cleanup();
});

const cellOf = async (item: string) => (await db().from("metrics").select("id").eq("hierarchy_item_id", items.get(item)!).eq("hierarchy_number_id", sales).single().throwOnError()).data!.id as number;
const codes = new Map<number, string>();
/** A value, or a Correction of it, sent in by the API for the owner of the cell. */
async function enter(item: string, value: number, period = MARCH) {
  const metric = await cellOf(item);
  const code = codes.get(metric) ?? (await ws.token(metric, owner.personId!));
  codes.set(metric, code);
  const quiet = { notifyCorrection: async () => {}, afterValue: async () => [] };
  expect(await submitValue({ source: "api", sender: code, text: String(value), value: { value }, period }, quiet)).toMatchObject({ ok: true });
}
const read = (names: string[], period = MARCH, who = owner) => getSums(who, { numberId: sales, itemIds: names.map((n) => items.get(n)!), periodStarts: [period] });
/** The figures of these items as [value, in, of]. */
async function figures(names: string[], period = MARCH, who = owner) {
  const sums = await read(names, period, who);
  return Object.fromEntries(sums.map((s) => [names.find((n) => items.get(n) === s.itemId)!, [s.value, s.countIn, s.countOf]]));
}
const move = async (item: string, parent: string, from: string) => moveItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from, itemId: items.get(item), parentId: items.get(parent) });

describe("stored sums", () => {
  it("add up from the items below after a value and a Correction, and keep one row each", async () => {
    await enter("Germany", 100);
    await enter("Sweden", 7);
    expect((await read(["DACH"]))[0]).toMatchObject({ value: null, countIn: null, updating: true });
    await runHierarchySums();
    expect(await figures(["Group", "DACH", "Nordics", "Germany"])).toEqual({ Group: [107, 2, 3], DACH: [100, 1, 2], Nordics: [7, 1, 1] });
    await enter("Germany", 120);
    await enter("Austria", 0.1);
    await runHierarchySums();
    expect(await figures(["Group", "DACH"])).toEqual({ Group: [127.1, 3, 3], DACH: [120.1, 2, 2] });
    const { data } = await db().from("hierarchy_sums").select("value, value_sealed").eq("workspace_id", ws.id).throwOnError();
    expect(data).toHaveLength(3);
    expect(data!.every((r) => r.value === null && typeof r.value_sealed === "string" && !r.value_sealed.includes("127.1"))).toBe(true);
  });

  it("leave out a value waiting for Approval or rejected", async () => {
    const metric = await cellOf("Germany");
    const set = async (state: string, rejected: boolean) => {
      await db().from("period_states").upsert({ workspace_id: ws.id, metric_id: metric, period_start: MARCH, state, rejected }, { onConflict: "metric_id,period_start" }).throwOnError();
    };
    for (const [state, rejected] of [["approval", false], ["submitted", true]] as const) {
      await set(state, rejected);
      expect((await read(["Group"]))[0]).toMatchObject({ value: null, updating: true });
      await runHierarchySums();
      expect(await figures(["Group", "DACH"])).toEqual({ Group: [7.1, 2, 3], DACH: [0.1, 1, 2] });
      await set("published", false);
      await runHierarchySums();
      expect(await figures(["DACH"])).toEqual({ DACH: [120.1, 2, 2] });
    }
  });

  it("follow a move from its month, and keep the earlier months", async () => {
    await enter("Germany", 30, APRIL);
    await enter("Sweden", 4, APRIL);
    await runHierarchySums();
    await move("Germany", "Nordics", "2026-04");
    expect((await read(["DACH"]))[0]).toMatchObject({ value: null, updating: true });
    await runHierarchySums();
    expect(await figures(["Group", "DACH", "Nordics"], APRIL)).toEqual({ Group: [34, 2, 3], DACH: [null, 0, 1], Nordics: [34, 2, 2] });
    expect(await figures(["DACH", "Nordics"], MARCH)).toEqual({ DACH: [120.1, 2, 2], Nordics: [7, 1, 1] });
  });

  it("are shown only to someone who sees every part, in the tree of that month", async () => {
    expect(await read(["Group", "DACH", "Nordics"], MARCH, member)).toEqual([]);
    await giveItemAccess(owner, { itemId: items.get("DACH"), personId: member.personId });
    // Germany left DACH in April: April's DACH has no part the person misses, March's has one.
    expect(await figures(["Group", "DACH"], APRIL, member)).toEqual({ DACH: [null, 0, 1] });
    expect(await figures(["Group", "DACH"], MARCH, member)).toEqual({});
    await expect(getSums({ ...member, viaKey: true } as Actor, { numberId: sales, itemIds: [items.get("DACH")!], periodStarts: [MARCH] })).rejects.toThrow(Forbidden);
  });

  it("do not lose a move made while the job is at work", async () => {
    await enter("Austria", 5, APRIL);
    spy.after = { table: "hierarchy_memberships", run: async () => { await move("Austria", "Nordics", "2026-04"); } };
    await runHierarchySums();
    expect(spy.after).toBeNull();
    await runHierarchySums();
    expect(await figures(["Nordics"], APRIL)).toEqual({ Nordics: [39, 3, 3] });
  });

  it("keep a move that was taken back until the job has worked it out again", async () => {
    await move("Sweden", "DACH", "2026-04");
    await move("Sweden", "Nordics", "2026-04");
    expect((await read(["Nordics"], APRIL))[0]).toMatchObject({ value: null, updating: true });
    await runHierarchySums();
    expect(await figures(["Nordics"], APRIL)).toEqual({ Nordics: [39, 3, 3] });
  });

  it("keep the sum of a condensed period through a save that moves nothing", async () => {
    const metric = await cellOf("Sweden");
    await db().from("condensed_values").insert({ id: crypto.randomUUID(), workspace_id: ws.id, metric_id: metric, period_start: MARCH, period_end: "2026-03-31", span: "month", held: 1, of: 1, payload: "condensed" }).throwOnError();
    const kept = await figures(["Nordics"], MARCH);
    const { data: place } = await db().from("hierarchy_memberships").select("*").eq("item_id", items.get("Sweden")!).eq("parent_id", items.get("Nordics")!).limit(1).single().throwOnError();
    const row = place as Record<string, unknown> & { id: string };
    await db().from("hierarchy_memberships").update({ parent_id: row.parent_id }).eq("id", row.id).throwOnError();
    expect((await db().from("hierarchy_sum_moves").select("stamp").eq("workspace_id", ws.id).throwOnError()).data).toHaveLength(0);
    await db().from("hierarchy_memberships").delete().eq("id", row.id).throwOnError();
    await db().from("hierarchy_memberships").insert({ ...row, id: undefined }).throwOnError();
    await runHierarchySums();
    expect(await figures(["Nordics"], MARCH)).toEqual(kept);
    expect(kept).toEqual({ Nordics: [7, 1, 1] });
  });

  it("drop the sum of a condensed period when another part of it changes", async () => {
    const metric = await cellOf("Austria");
    await db().from("condensed_values").insert({ id: crypto.randomUUID(), workspace_id: ws.id, metric_id: metric, period_start: MARCH, period_end: "2026-03-31", span: "month", held: 1, of: 1, payload: "condensed" }).throwOnError();
    expect(await figures(["DACH"], MARCH)).toEqual({ DACH: [120.1, 2, 2] });
    await db().from("period_states").upsert({ workspace_id: ws.id, metric_id: await cellOf("Germany"), period_start: MARCH, state: "submitted", rejected: true }, { onConflict: "metric_id,period_start" }).throwOnError();
    await runHierarchySums();
    expect(await figures(["DACH"], MARCH)).toEqual({ DACH: [null, 0, 2] });
  });

  it("drop a sum written between a move and the move back, and keep one that was not", async () => {
    const april = async (item: string) => (await db().from("hierarchy_sums").select("*").eq("number_id", sales).eq("item_id", items.get(item)!).eq("period_start", APRIL).maybeSingle().throwOnError()).data as { tree_version: number; stale: boolean } | null;
    const treeVersion = async () => Number(((await db().from("hierarchies").select("tree_version").eq("id", hierarchy).single().throwOnError()).data as { tree_version: number }).tree_version);
    const before = await treeVersion();
    await move("Sweden", "DACH", "2026-04");
    // The move makes what it touches stale at once, and a sum for the earlier tree can no longer be written.
    expect((await april("Nordics"))?.stale).toBe(true);
    const gone = { p_hierarchy: hierarchy, p_number: sales, p_period: APRIL, p_rows: [], p_gone: [items.get("Nordics")], p_keep: [] };
    const token = (await db().rpc("claim_hierarchy_sums", { p_workspace: ws.id, p_seconds: 60 }).throwOnError()).data as string;
    const late = await db().rpc("write_hierarchy_sums", { ...gone, p_version: before, p_token: token }).throwOnError();
    expect(late.data).toBe(false);
    // No one claims twice, and a run whose claim is not the one held writes nothing.
    expect((await db().rpc("claim_hierarchy_sums", { p_workspace: ws.id, p_seconds: 60 }).throwOnError()).data).toBeNull();
    const stale = await db().rpc("write_hierarchy_sums", { ...gone, p_version: await treeVersion(), p_token: crypto.randomUUID() }).throwOnError();
    expect(stale.data).toBeNull();
    expect(await april("Nordics")).not.toBeNull();
    await db().from("hierarchy_sum_runs").delete().eq("workspace_id", ws.id).throwOnError();
    // As the job would have left it, had it written DACH while Sweden was there.
    await db().from("hierarchy_sums").update({ tree_version: await treeVersion() }).eq("number_id", sales).eq("item_id", items.get("DACH")!).eq("period_start", APRIL).throwOnError();
    await move("Sweden", "Nordics", "2026-04");
    expect(await april("Nordics")).not.toBeNull();
    expect(await april("DACH")).toBeNull();
    await runHierarchySums();
    expect((await april("Nordics"))?.stale).toBe(false);
    expect(await figures(["Nordics"], APRIL)).toEqual({ Nordics: [39, 3, 3] });
  });

  it("read what is waiting in an order that cannot miss a move, and show nothing until it is worked out", async () => {
    await addItem(owner, { hierarchyId: hierarchy, version: (await getHierarchy(owner, hierarchy)).version, from: "2026-01", name: "Norway", parentId: items.get("Nordics") }).then(({ id }) => items.set("Norway", id));
    spy.reads.length = 0;
    expect((await read(["Nordics"], APRIL))[0]).toMatchObject({ value: null, updating: true });
    expect(spy.reads.indexOf("done hierarchy_sum_moves")).toBeLessThan(spy.reads.indexOf("ask hierarchy_sum_marks"));
    await runHierarchySums();
    expect(await figures(["Nordics"], APRIL)).toEqual({ Nordics: [39, 3, 4] });
  });

  it("write nothing from values read while their period was being condensed", async () => {
    const kept = await figures(["Nordics"], APRIL);
    const metric = await cellOf("Germany");
    await enter("Germany", 31, APRIL);
    condensing.after = async () => {
      await db().from("condensed_values").insert({ id: crypto.randomUUID(), workspace_id: ws.id, metric_id: metric, period_start: APRIL, period_end: "2026-04-30", span: "month", held: 1, of: 1, payload: "condensed" }).throwOnError();
      await db().from("observations").delete().eq("metric_id", metric).eq("period_start", APRIL).throwOnError();
    };
    await runHierarchySums();
    expect(condensing.after).toBeNull();
    expect(await figures(["Nordics"], APRIL)).toEqual(kept);
    expect(kept).toEqual({ Nordics: [39, 3, 4] });
  });
});
