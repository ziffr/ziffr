import { describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";

const handover = vi.fn(async () => ({ url: "https://billing.example/pricing", token: "aa.bb" }));
vi.mock("@ziffr/core/cloud-api", () => ({ handover: () => handover(), handoverAddress: (h: { url: string; token: string }) => `${h.url}#handover=${h.token}` }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({}) }));
const { POST } = await import("./route");

const post = (origin: string | null, body: Record<string, string>) => POST(new Request("https://app.example/settings/size/handover", { method: "POST", headers: origin ? { origin } : {}, body: new URLSearchParams(body) }));

describe("the handover for the framed plans", () => {
  it("answers the frame's address, token in the fragment, never cached and readable by no other origin", async () => {
    const r = await post("https://app.example", { to: "size", embed: "1" });
    expect(await r.json()).toEqual({ src: "https://billing.example/pricing?embed=1#handover=aa.bb" });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });
  it("refuses another origin before any token is made", async () => {
    handover.mockClear();
    for (const origin of ["https://evil.example", "null", null]) expect((await post(origin, { embed: "1" })).status).toBe(403);
    expect(handover).not.toHaveBeenCalled();
  });
  it("gives no address to who may not use the handover", async () => {
    handover.mockRejectedValueOnce(new Forbidden("Only Owners change the plan."));
    const r = await post("https://app.example", { embed: "1" });
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain("handover=");
  });
});
