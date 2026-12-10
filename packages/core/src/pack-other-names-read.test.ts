// Reading the words a Workspace's Metrics answer to, for a Pack's Other Names (#2507; GLOSSARY: Other Name, Pack): a
// failed read or a missed page must never make a word look free, so the words are all left out (counted, not named).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

type Page = { data: unknown[] | null; error: unknown };
const pages: Page[] = [];
vi.mock("./db", () => ({ db: () => ({ from: () => { const q: Record<string, unknown> = {}; for (const k of ["select", "eq", "order"]) q[k] = () => q; q.range = () => Promise.resolve(pages.shift() ?? { data: [], error: null }); return q; } }) }));
vi.mock("./sealed-columns", () => ({ UNREADABLE_METRIC: "A Metric", openRows: async (_t: string, _w: string, rows: { other_names?: string | null }[]) => rows.map((r) => (typeof r.other_names === "string" && r.other_names.startsWith("w1.") ? { ...r, other_names: null } : r)) }));
vi.mock("./access", () => ({ visibleMetricIdsStrict: async (_w: string, _p: string, metrics: { id: number }[]) => new Set(metrics.map((m) => m.id)) }));

import { otherNamesFromEntry } from "./pack-other-names";

// A fresh actor per test: the words are kept for one actor for a short time.
const someone = () => ({ workspaceId: "w", personId: "p", role: "member" }) as Actor;
const row = (id: number, name: string, other_names: string | null = null) => ({ id, name, other_names });

beforeEach(() => { pages.length = 0; });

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

  it("leaves every word out, counted, when a Metric's name does not open", async () => {
    pages.push({ data: [row(1, "A Metric")], error: null });
    expect(await otherNamesFromEntry(someone(), "New", ["flowers"])).toEqual({ names: [], leftOut: [], hidden: 1 });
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
