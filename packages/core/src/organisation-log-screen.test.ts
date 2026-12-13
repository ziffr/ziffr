// The Organisation Log read fails closed (GLOSSARY: Organisation Log; spec 0114, #2919): a database error throws, never an empty list.
import { describe, expect, it, vi } from "vitest";

vi.mock("./organisations", () => ({ organisationActor: async (_a: unknown, id: string) => ({ personId: "p", organisationId: id }) }));
vi.mock("./organisation-gate", () => ({ assertOrganisationAdminScreens: async () => undefined }));
vi.mock("./db", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "in", "ilike", "is", "limit"]) chain[m] = () => chain;
  chain.range = async () => ({ data: null, error: { message: "boom" }, count: null });
  chain.then = (res: (v: unknown) => void) => res({ data: null, error: { message: "boom" } });
  return { db: () => ({ from: () => chain }) };
});

import { organisationLog } from "./organisation-log-screen";

describe("organisationLog read errors", () => {
  it("throws on a read error, with and without a search", async () => {
    await expect(organisationLog({ personId: "p", organisationId: "o" })).rejects.toThrow("could not be read");
    await expect(organisationLog({ personId: "p", organisationId: "o" }, { person: "ben" })).rejects.toThrow("could not be read");
  });
});
