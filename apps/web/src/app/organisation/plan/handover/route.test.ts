import { describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";

const handover = vi.fn(async (..._a: unknown[]) => ({ url: "https://billing.example/pricing", token: "aa.bb" }));
vi.mock("@ziffr/core/cloud-handover", () => ({ organisationHandover: (...a: unknown[]) => handover(...a) }));
vi.mock("@ziffr/core/cloud-api", () => ({ handoverAddress: (h: { url: string; token: string }) => `${h.url}#handover=${h.token}` }));
vi.mock("@ziffr/core/organisations", () => ({ organisationOfWorkspaceId: async () => ({ id: "org-1", name: "Acme" }) }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "stand-in-actor", workspaceId: "w1" }), viewerId: async () => "me" }));
let screens = true;
vi.mock("@ziffr/core/organisation-gate", () => ({ organisationAdminScreensOn: async () => screens }));
const { POST } = await import("./route");
const post = (origin: string | null, body: Record<string, string>) => POST(new Request("https://app.example/organisation/plan/handover", { method: "POST", headers: origin ? { origin } : {}, body: new URLSearchParams(body) }));

describe("the Organisation's handover", () => {
  it("takes the Organisation from the server and the person who is signed in, and puts the token in the fragment", async () => {
    const r = await post("https://app.example", { to: "billing", embed: "1", organisation: "someone-elses" });
    expect(await r.json()).toEqual({ src: "https://billing.example/pricing?embed=1#handover=aa.bb" });
    expect(handover).toHaveBeenCalledWith({ personId: "me" }, "org-1", "billing", { fromWorkspaceId: "w1" });
  });
  it("refuses another origin before any token is made", async () => {
    handover.mockClear();
    expect((await post("https://evil.example", { to: "size" })).status).toBe(403);
    expect(handover).not.toHaveBeenCalled();
  });
  it("gives no address to who may not", async () => {
    handover.mockRejectedValueOnce(new Forbidden("Forbidden"));
    const r = await post("https://app.example", { to: "size" });
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain("handover=");
  });
  it("has its own gate: with the Organisation screens off it refuses even when the core would allow", async () => {
    handover.mockClear();
    screens = false;
    try {
      const r = await post("https://app.example", { to: "size" });
      expect(r.status).toBe(404);
      expect(handover).not.toHaveBeenCalled();
    } finally { screens = true; }
  });
});
