// The Billing Owner actions (GLOSSARY: Billing Owner; spec 0114a, A4): the person is the signed-in one, the Organisation of an offer is
// the server's, and the answer is only ok, not_eligible or one plain "not allowed".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";

const core = { offer: vi.fn(), accept: vi.fn(), decline: vi.fn(), withdraw: vi.fn() };
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@ziffr/core/organisation-billing", () => ({
  offerOrganisationBilling: (...a: unknown[]) => core.offer(...a),
  acceptOrganisationBilling: (...a: unknown[]) => core.accept(...a),
  declineOrganisationBilling: (...a: unknown[]) => core.decline(...a),
  withdrawOrganisationBillingOffer: (...a: unknown[]) => core.withdraw(...a),
}));
vi.mock("@ziffr/core/organisations", () => ({ organisationOfWorkspaceId: async () => ({ id: "org-from-server" }) }));
let demo = false;
vi.mock("@/lib/auth", () => ({ isDemo: async () => demo }));
vi.mock("@/lib/viewer", () => ({ DEMO_WORKSPACE_ID: "d3e00000-0000-4000-8000-000000000001", currentWorkspaceId: async () => "w1", viewerId: async () => "me" }));

import { acceptBillingOffer, declineBillingOffer, offerBilling, withdrawBillingOffer } from "./actions";

beforeEach(() => { demo = false; Object.values(core).forEach((f) => f.mockReset()); });

describe("billing actions", () => {
  it("offers as the signed-in person in the server's Organisation, and echoes only ok", async () => {
    core.offer.mockResolvedValue(undefined);
    expect(await offerBilling("anna")).toEqual({ ok: true });
    expect(core.offer).toHaveBeenCalledWith({ personId: "me" }, "org-from-server", "anna");
  });
  it("says not_eligible for a person who cannot take it, and not_allowed for everything else", async () => {
    core.offer.mockRejectedValueOnce(new Refused("Billing goes to a person who holds a role in this Organisation."));
    expect(await offerBilling("x")).toEqual({ ok: false, reason: "not_eligible" });
    core.offer.mockRejectedValueOnce(new Forbidden("Only the Billing Owner offers billing."));
    expect(await offerBilling("x")).toEqual({ ok: false, reason: "not_allowed" });
    core.offer.mockRejectedValueOnce(new Refused("Something else"));
    expect(await offerBilling("x")).toEqual({ ok: false, reason: "not_allowed" });
  });
  it("gives one answer for a stranger, an unknown, a malformed and an implicit Organisation", async () => {
    core.accept.mockRejectedValue(new Forbidden("You cannot handle billing for this Organisation."));
    core.decline.mockRejectedValue(new Forbidden("Billing was not offered to you."));
    const answers = await Promise.all([acceptBillingOffer("not-an-id"), acceptBillingOffer("0".repeat(8) + "-0000-0000-0000-" + "0".repeat(12)), declineBillingOffer("zzz")]);
    expect(new Set(answers.map((a) => JSON.stringify(a)))).toEqual(new Set([JSON.stringify({ ok: false, reason: "not_allowed" })]));
  });
  it("accepts and declines as the signed-in person with the id as a string", async () => {
    core.accept.mockResolvedValue(undefined);
    core.decline.mockResolvedValue(undefined);
    expect(await acceptBillingOffer("o1")).toEqual({ ok: true });
    expect(core.accept).toHaveBeenCalledWith({ personId: "me" }, "o1");
    expect(await declineBillingOffer(5 as never)).toEqual({ ok: true });
    expect(core.decline).toHaveBeenCalledWith({ personId: "me" }, "5");
  });
  it("withdraws in the server's Organisation", async () => {
    core.withdraw.mockResolvedValue(undefined);
    expect(await withdrawBillingOffer()).toEqual({ ok: true });
    expect(core.withdraw).toHaveBeenCalledWith({ personId: "me" }, "org-from-server");
  });
  it("lets an unexpected error through instead of answering it", async () => {
    core.withdraw.mockRejectedValue(new TypeError("boom"));
    await expect(withdrawBillingOffer()).rejects.toThrow("boom");
  });
  it("refuses in the demo before the core is asked", async () => {
    demo = true;
    const r = await offerBilling("anna");
    expect(r).toHaveProperty("error");
    expect(core.offer).not.toHaveBeenCalled();
  });
});
