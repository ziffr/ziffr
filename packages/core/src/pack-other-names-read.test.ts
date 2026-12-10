// Reading the words a Workspace's Metrics answer to, for a Pack's Other Names (#2507; GLOSSARY: Other Name, Pack): a
// failed read or a missed page must never make a word look free, so the words are all left out (counted, not named).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

type Page = { data: unknown[] | null; error: unknown };
const pages: Page[] = [];
vi.mock("./db", () => ({ db: () => ({ from: () => { const q: Record<string, unknown> = {}; for (const k of ["select", "eq", "order"]) q[k] = () => q; q.range = () => Promise.resolve(pages.shift() ?? { data: [], error: null }); return q; } }) }));
vi.mock("./sealed-columns", () => ({ openRows: async (_t: string, _w: string, rows: unknown[]) => rows }));
vi.mock("./access", () => ({ visibleMetricIdsStrict: async (_w: string, _p: string, metrics: { id: number }[]) => new Set(metrics.map((m) => m.id)) }));

import { otherNamesFromEntry } from "./pack-other-names";

const actor = { workspaceId: "w", personId: "p", role: "member" } as Actor;
const row = (id: number, name: string, other_names: string | null = null) => ({ id, name, other_names });

beforeEach(() => { pages.length = 0; });

describe("otherNamesFromEntry reads", () => {
  it("leaves every word out, counted and not named, when the read fails", async () => {
    pages.push({ data: null, error: { message: "down" } });
    expect(await otherNamesFromEntry(actor, "New", ["flowers", "deco"])).toEqual({ names: [], leftOut: [], hidden: 2 });
  });

  it("still blocks a word held by a Metric on a later page", async () => {
    pages.push({ data: Array.from({ length: 1000 }, (_, i) => row(i + 1, `Metric ${i + 1}`)), error: null });
    pages.push({ data: [row(1001, "Last one", '["flowers"]')], error: null });
    const r = await otherNamesFromEntry(actor, "New", ["flowers", "deco"]);
    expect(r.names).toEqual(["deco"]);
    expect(r.leftOut).toEqual(["flowers"]);
  });
});
