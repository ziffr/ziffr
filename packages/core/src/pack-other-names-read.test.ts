// Reading the words a Workspace's Metrics answer to, for a Pack's Other Names (#2507; GLOSSARY: Other Name, Pack): a
// failed read or a missed page must never make a word look free, so the words are all left out (counted, not named).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

type Page = { data: unknown[] | null; error: unknown };
const pages: Page[] = [];
const selects: string[] = [];
const after: unknown[] = [];
// The Metrics are read as pages (select/eq/gt/order/limit); the claims table answers as if every claim is won.
vi.mock("./db", () => ({ db: () => ({ from: (table: string) => { const q: Record<string, unknown> = {}; for (const k of ["eq", "order", "lt", "in", "delete"]) q[k] = () => q; q.select = (cols: string) => { if (table === "metrics") selects.push(cols); return q; }; q.gt = (_c: string, v: unknown) => { after.push(v); return q; }; q.limit = () => Promise.resolve(pages.shift() ?? { data: [], error: null }); q.upsert = () => ({ select: () => Promise.resolve({ data: [{ word_key: "k" }], error: null }) }); (q as { then: unknown }).then = undefined; return q; } }) }));
vi.mock("./workspace-keys", () => ({ normaliseForIndex: (v: string) => v.trim().toLowerCase(), workspaceCipher: async () => ({ workspaceId: "w", blindIndex: (_p: string, v: string) => `b.${v}`, open: (_a: unknown, stored: string) => (stored.startsWith("w1.") ? null : stored) }) }));
vi.mock("./sealed-columns", () => ({ UNREADABLE_METRIC: "A Metric", openRows: async (_t: string, _w: string, rows: { other_names?: string | null }[]) => rows.map((r: { name?: string; other_names?: string | null }) => ({ ...r, name: r.name?.startsWith("w1.") ? "A Metric" : r.name, other_names: typeof r.other_names === "string" && r.other_names.startsWith("w1.") ? null : r.other_names })) }));
vi.mock("./access", () => ({ visibleMetricIdsStrict: async (_w: string, _p: string, metrics: { id: number }[]) => new Set(metrics.map((m) => m.id)) }));

import { otherNamesFromEntry } from "./pack-other-names";

// A fresh actor per test: the words are kept for one actor for a short time.
const someone = () => ({ workspaceId: "w", personId: "p", role: "member" }) as Actor;
const row = (id: number, name: string, other_names: string | null = null) => ({ id, name, other_names });

beforeEach(() => { pages.length = 0; selects.length = 0; after.length = 0; });

describe("otherNamesFromEntry reads", () => {
  it("leaves every word out, counted and not named, when the read fails", async () => {
    pages.push({ data: null, error: { message: "down" } });
    expect(await otherNamesFromEntry(someone(), "New", ["flowers", "deco"])).toEqual({ names: [], leftOut: [], hidden: 2 });
  });

  it("still blocks a word held by a Metric on a later page", async () => {
    pages.push({ data: Array.from({ length: 1000 }, (_, i) => row(i + 1, `Metric ${i + 1}`)), error: null });
    pages.push({ data: [row(1001, "Last one", '["flowers"]')], error: null });
    const r = await otherNamesFromEntry(someone(), "New", ["flowers", "deco"]);
    expect(r.names).toEqual(["deco"]);
    expect(r.leftOut).toEqual(["flowers"]);
  });

  it("leaves every word out, counted, when a Metric's name was sealed and does not open", async () => {
    pages.push({ data: [row(1, "w1.sealed")], error: null });
    expect(await otherNamesFromEntry(someone(), "New", ["flowers"])).toEqual({ names: [], leftOut: [], hidden: 1 });
  });

  it("does not mistake a Metric truly called A Metric for an unreadable one", async () => {
    pages.push({ data: [row(1, "A Metric", '["flowers"]')], error: null });
    const r = await otherNamesFromEntry(someone(), "New", ["flowers", "deco"]);
    expect(r).toEqual({ names: ["deco"], leftOut: ["flowers"], hidden: 0 });
  });

  it("pages on the id after the last one read, so a deleted Metric skips no row", async () => {
    pages.push({ data: Array.from({ length: 1000 }, (_, i) => row(i + 1, `Metric ${i + 1}`)), error: null });
    pages.push({ data: [row(1005, "Last one")], error: null });
    await otherNamesFromEntry(someone(), "New", ["flowers"]);
    expect(after).toEqual([0, 1000]);
  });

  it("reads the columns the visibility rules need, uses_offered_inputs among them", async () => {
    await otherNamesFromEntry(someone(), "New", ["flowers"]);
    expect(selects[0]).toMatch(/\buses_offered_inputs\b/);
  });

  it("reads fresh for a second person in another Workspace", async () => {
    pages.push({ data: [row(1, "Shop")], error: null });
    expect((await otherNamesFromEntry(someone(), "First", ["shop"])).names).toEqual([]);
    pages.push({ data: [row(7, "Other")], error: null });
    const elsewhere = { workspaceId: "w2", personId: "q", role: "member" } as Actor;
    expect((await otherNamesFromEntry(elsewhere, "Second", ["shop"])).names).toEqual(["shop"]);
  });

  it("leaves every word out, counted, when a Metric's Other Names do not open", async () => {
    pages.push({ data: [{ id: 1, name: "Shop", other_names: "w1.sealed" }], error: null });
    const r = await otherNamesFromEntry(someone(), "New", ["flowers"]);
    expect(r).toEqual({ names: [], leftOut: [], hidden: 1 });
  });

  it("reads the Workspace once for one actor, and words taken a moment ago still block", async () => {
    const a = someone();
    pages.push({ data: [row(1, "Shop")], error: null });
    expect((await otherNamesFromEntry(a, "First", ["flowers"])).names).toEqual(["flowers"]);
    // No page is left: a second read would find no Metrics at all and could not know "Shop".
    const second = await otherNamesFromEntry(a, "Second", ["flowers", "shop"]);
    expect(second.names).toEqual([]);
    expect(second.leftOut).toEqual(["flowers", "shop"]);
  });
});
