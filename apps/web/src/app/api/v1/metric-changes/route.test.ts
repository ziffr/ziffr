// Change many Metrics over the API (spec 0138): changing access is never an assistant's, as on POST /shares.
import { describe, expect, it, vi } from "vitest";

const change = vi.fn<(...args: unknown[]) => Promise<object>>(async () => ({ dry_run: true, changed: 0, already: 0, cannot: 0, metrics: [] }));
vi.mock("@ziffr/core/api-metric-changes", () => ({ changeMetricsWithKey: (...args: unknown[]) => change(...args) }));
vi.mock("@/lib/mcp-context", () => ({ calledFromMcp: () => true }));
vi.mock("@/lib/api", () => ({
  keyRoute: (_scope: unknown, handler: (actor: unknown, req: Request) => Promise<Response>) => (req: Request) => handler({}, req),
  apiError: (code: string, message: string) => Response.json({ code, message }, { status: code === "forbidden" ? 403 : 422 }),
  json: (body: unknown) => Response.json(body),
  jsonBody: (req: Request) => req.json(),
}));

const { POST } = await import("./route");
const call = (body: unknown) => (POST as unknown as (req: Request) => Promise<Response>)(new Request("http://x/api/v1/metric-changes", { method: "POST", body: JSON.stringify(body) }));

describe("POST /metric-changes from an assistant", () => {
  it("refuses changing access, dry run included, and reaches the core for other changes", async () => {
    for (const dry_run of [true, false]) expect((await call({ change: "access", metrics: ["a"], mode: "add", person: "p", dry_run })).status).toBe(403);
    expect(change).not.toHaveBeenCalled();
    expect((await call({ change: "tags", metrics: ["a"], mode: "add", names: ["x"], dry_run: true })).status).toBe(200);
  });
});
