// The Organisation Log page (GLOSSARY: Organisation Log; spec 0114, #2919): the Organisation comes from the server, never the
// address; the core's refusal is "not found"; the filter and the search are handed to the core as they are, to be checked there.
import { describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";

const log = vi.fn();
vi.mock("@ziffr/core/organisation-log-screen", () => ({ organisationLog: (...a: unknown[]) => log(...a) }));
vi.mock("@ziffr/core/organisations", () => ({ organisationOfWorkspaceId: async () => ({ id: "org-from-server", name: "Acme" }) }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ personId: "p1", workspaceId: "w1" }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import OrganisationLogPage from "./page";

describe("OrganisationLogPage", () => {
  it("asks the core for the server's Organisation, whatever the address says", async () => {
    log.mockResolvedValue({ entries: [], total: 0, page: 1, pageSize: 25, kinds: [] });
    await OrganisationLogPage({ searchParams: Promise.resolve({ q: "ben", kind: "Admin added", page: "2", organisationId: "evil" } as never) });
    expect(log).toHaveBeenCalledWith({ personId: "p1", organisationId: "org-from-server" }, { person: "ben", kind: "Admin added", page: 2 });
  });
  it("is 'not found' for anyone the core refuses", async () => {
    log.mockRejectedValue(new Forbidden("no"));
    await expect(OrganisationLogPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("lets a read error through rather than showing an empty log", async () => {
    log.mockRejectedValue(new Error("The Organisation Log could not be read."));
    await expect(OrganisationLogPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("could not be read");
  });
});
