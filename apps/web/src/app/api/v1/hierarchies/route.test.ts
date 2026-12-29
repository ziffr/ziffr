// POST /api/v1/hierarchies (spec 0142; GLOSSARY: Hierarchy): the body limit holds the documented 256 KB tree file.
import { describe, expect, it, vi } from "vitest";

const create = vi.fn(async () => ({ id: "h", preview: null }));
vi.mock("@ziffr/ee-hierarchies", () => ({ createHierarchyWithKey: create, readHierarchiesWithKey: vi.fn() }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  keyRoute: () => () => {},
  wordedRoute: (_scope: string, handler: (actor: unknown, req: Request) => unknown) => (req: Request) => handler({}, req),
}));

const { POST } = await import("./route");
const post = (file: string) => (POST as unknown as (req: Request) => Promise<Response>)(new Request("http://ziffr.test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Sales", from: "2026-01", file }) }));

describe("POST /api/v1/hierarchies", () => {
  it("takes a tree file of 256 KB, whose line ends are escaped in JSON", async () => {
    const res = await post("\n".repeat(256 * 1024));
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalled();
  });
});
