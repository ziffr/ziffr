// The Billing page (GLOSSARY: Billing Owner; spec 0114a, A4): the Organisation comes from the server, whoever the core refuses gets
// "not found", and the Organisation's screens must be on.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";

const state = vi.fn();
const people = vi.fn();
let screensOn = true;
vi.mock("@ziffr/core/organisation-billing", () => ({ organisationBillingState: (...a: unknown[]) => state(...a) }));
vi.mock("@ziffr/core/organisation-people", () => ({ listOrganisationPeople: (...a: unknown[]) => people(...a) }));
vi.mock("@ziffr/core/organisation-gate", () => ({ organisationAdminScreensOn: async () => screensOn }));
vi.mock("@ziffr/core/organisations", () => ({ organisationOfWorkspaceId: async () => ({ id: "org-from-server", name: "Acme" }) }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "p1", workspaceId: "w1" }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("./buttons", () => ({ ChangeBillingOwner: () => null, WithdrawOfferButton: () => null }));

import OrganisationBillingPage from "./page";

beforeEach(() => { screensOn = true; state.mockReset(); people.mockReset(); });

describe("OrganisationBillingPage", () => {
  it("asks the core for the server's Organisation, whatever the address says", async () => {
    state.mockResolvedValue({ billingOwner: { id: "p1", name: "Me" }, isDefault: true, pending: null, mayOffer: true, isBillingOwner: true });
    people.mockResolvedValue({ people: [] });
    await OrganisationBillingPage({ searchParams: Promise.resolve({ organisationId: "evil" } as never) });
    expect(state).toHaveBeenCalledWith({ personId: "p1" }, "org-from-server");
  });
  it("is 'not found' for anyone the core refuses", async () => {
    state.mockRejectedValue(new Forbidden("no"));
    await expect(OrganisationBillingPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("is 'not found' while the Organisation screens are off", async () => {
    screensOn = false;
    await expect(OrganisationBillingPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(state).not.toHaveBeenCalled();
  });
  it("lets a read error through", async () => {
    state.mockRejectedValue(new Error("Billing could not be read."));
    await expect(OrganisationBillingPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("could not be read");
  });
});
