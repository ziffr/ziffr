// GET /api/v1/hierarchies/items/{itemId} (GLOSSARY: Hierarchy Item): a read while a sum is being worked out answers.
import { describe, expect, it, vi } from "vitest";

const row = { itemId: "i", name: "DACH", hasBelow: true, sum: { value: null, countIn: null, countOf: 2, updating: true }, own: null, slug: null, ownRollsUp: false, notApplicable: false, target: null, gap: null };
vi.mock("@ziffr/ee-hierarchies", () => ({ readItemWithKey: async () => ({ hierarchy: { id: "h", name: "Sales" }, path: [], numbers: [], number: null, period: null, item: row, below: [] }) }));
vi.mock("@/lib/api", () => ({ json: (body: unknown) => Response.json(body), keyRoute: (_scope: string, run: unknown) => run }));

import { GET } from "./route";

describe("reading an item while its sum is updating", () => {
  it("answers count_in as null", async () => {
    const run = GET as unknown as (actor: unknown, req: Request, ctx: unknown) => Promise<Response>;
    const res = await run({}, new Request("http://x/api/v1/hierarchies/items/i"), { params: Promise.resolve({ itemId: "i" }) });
    expect((await res.json()).item.added_up).toEqual({ value: null, count_in: null, count_of: 2, updating: true });
  });
});
