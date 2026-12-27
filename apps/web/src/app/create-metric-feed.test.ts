// New metric with a new Feed and a template (GLOSSARY: Metric, Feed, Automation Template): the action makes the Feed,
// adds it to the Metric and redirects to the Metric's page, which opens the download; a failure leaves the Metric.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ createMetric: vi.fn(), createFeed: vi.fn(), addFeedToMetric: vi.fn() }));
// The action's module makes its database client when it is imported; nothing here reaches it.
vi.hoisted(() => { process.env.SUPABASE_URL ??= "http://localhost"; process.env.SUPABASE_SERVICE_ROLE_KEY ??= "unused"; });
vi.mock("@ziffr/core/metrics", async (original) => ({ ...(await original<object>()), createMetric: core.createMetric }));
vi.mock("@ziffr/core/feeds", async (original) => ({ ...(await original<object>()), createFeed: core.createFeed, addFeedToMetric: core.addFeedToMetric }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect ${url}`); } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ userId: "u1" }), DEMO_WORKSPACE_ID: "demo", VIEWER_COOKIE: "viewer" }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => false }));
vi.mock("@/lib/data", () => ({ getNumberStyle: async () => undefined }));
vi.mock("@/lib/once", () => ({ once: (_actor: unknown, _form: unknown, run: () => unknown) => run() }));
vi.mock("@/lib/demo-write", () => ({ asVisitor: (_name: string, run: () => unknown) => run(), attemptAsVisitor: (_name: string, run: () => unknown) => run() }));
import { createMetric } from "./actions";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: "Deals won", period: "monthly", ...fields })) f.set(k, v);
  return f;
};
const send = (fields: Record<string, string>) => createMetric(form(fields)).then(() => "no redirect", (e: Error) => e.message);

beforeEach(() => {
  vi.resetAllMocks();
  core.createMetric.mockResolvedValue({ id: 7, slug: "deals-won" });
  core.createFeed.mockResolvedValue({ id: "feed-1" });
});

describe("createMetric with a Feed", () => {
  it("makes the new Feed, adds it and opens the template's download", async () => {
    expect(await send({ new_feed: " HubSpot ", template: "google-sheets" })).toBe("redirect /metrics/deals-won?created=1&tab=settings&template=google-sheets&feed=feed-1");
    expect(core.createFeed).toHaveBeenCalledWith({ userId: "u1" }, "HubSpot", "events");
    expect(core.addFeedToMetric).toHaveBeenCalledWith({ userId: "u1" }, 7, "feed-1");
  });

  it("without a template goes to the Metric's page only", async () => {
    expect(await send({ new_feed: "HubSpot" })).toBe("redirect /metrics/deals-won?created=1");
  });

  it("with a chosen Feed makes none and opens the download for that one", async () => {
    expect(await send({ feeds: "feed-9", template: "google-sheets" })).toBe("redirect /metrics/deals-won?created=1&tab=settings&template=google-sheets&feed=feed-9");
    expect(core.createFeed).not.toHaveBeenCalled();
  });

  it("when the Feed cannot be made keeps the Metric and says it is partly set up", async () => {
    core.createFeed.mockRejectedValue(new Error("no"));
    expect(await send({ new_feed: "HubSpot", template: "google-sheets" })).toBe("redirect /metrics/deals-won?created=1&partly=1");
  });
});
