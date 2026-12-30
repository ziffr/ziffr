// The Organisation Log read fails closed (GLOSSARY: Organisation Log; spec 0114, #2919): a database error throws, never an empty list.
import { beforeEach, describe, expect, it, vi } from "vitest";

// Which table's read fails; the log read of a search first names the people in the log, then looks the profiles up.
const state = vi.hoisted(() => ({ failing: "organisation_log" as "organisation_log" | "profiles" | "none", lines: 1 }));

vi.mock("./organisations", () => ({ organisationActor: async (_a: unknown, id: string) => ({ personId: "p", organisationId: id }) }));
vi.mock("./organisation-gate", () => ({ assertOrganisationAdminScreens: async () => undefined }));
vi.mock("./db", () => {
  const make = (table: string) => {
    const fails = table === state.failing;
    // The log lists two people so the profile lookup is reached; the failing table answers with an error.
    const result = fails ? { data: null, error: { message: "boom" }, count: null } : { data: Array.from({ length: state.lines }, (_, i) => ({ id: i + 1, kind: "block.added", actor_id: "a", subject_person_id: "s" })), error: null, count: 1 };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "in", "ilike", "is", "not", "limit"]) chain[m] = () => chain;
    chain.range = async () => result;
    chain.then = (res: (v: unknown) => void) => res(result);
    return chain;
  };
  return { db: () => ({ from: (table: string) => make(table) }) };
});

import { organisationLog } from "./organisation-log-screen";

describe("organisationLog read errors", () => {
  beforeEach(() => {
    state.failing = "organisation_log";
    state.lines = 1;
  });
  it("throws on a read error, with and without a search", async () => {
    await expect(organisationLog({ personId: "p", organisationId: "o" })).rejects.toThrow("could not be read");
    await expect(organisationLog({ personId: "p", organisationId: "o" }, { person: "ben" })).rejects.toThrow("could not be read");
  });
  it("throws when only the profile read of a search fails", async () => {
    state.failing = "profiles";
    await expect(organisationLog({ personId: "p", organisationId: "o" }, { person: "ben" })).rejects.toThrow("could not be read");
  });
  it("says the search is too broad when any query returns the cap of 2000 lines, not only when the people lookup does", async () => {
    state.failing = "none";
    state.lines = 1;
    expect((await organisationLog({ personId: "p", organisationId: "o" }, { person: "ben" })).tooBroad).toBe(false);
    state.lines = 2000;
    expect((await organisationLog({ personId: "p", organisationId: "o" }, { person: "ben" })).tooBroad).toBe(true);
  });
});
