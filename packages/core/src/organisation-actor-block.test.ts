// The operator path of organisationActor refuses an Organisation Block, and a failed read of it (GLOSSARY: Organisation Block; spec 0114, #2944).
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ block: null as { person_id: string } | null, blockError: false }));

vi.mock("./installation-admins", () => ({ isInstallationAdmin: async () => true }));
vi.mock("./user-block", () => ({ personBlocked: async () => false }));
vi.mock("./db", () => {
  const make = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq"]) chain[m] = () => chain;
    chain.maybeSingle = async () => {
      if (table === "organisation_admins") return { data: null, error: null };
      if (table === "organisations") return { data: { implicit: true }, error: null };
      return state.blockError ? { data: null, error: { message: "boom" } } : { data: state.block, error: null };
    };
    return chain;
  };
  return { db: () => ({ from: (t: string) => make(t) }) };
});

import { Forbidden } from "./actor";
import { organisationActor } from "./organisations";

describe("organisationActor on the operator path", () => {
  beforeEach(() => { state.block = null; state.blockError = false; });
  it("lets an operator with no block through", async () => {
    expect((await organisationActor({ personId: "op" }, "org")).organisationId).toBe("org");
  });
  it("refuses an operator who has an Organisation Block there", async () => {
    state.block = { person_id: "op" };
    await expect(organisationActor({ personId: "op" }, "org")).rejects.toBeInstanceOf(Forbidden);
  });
  it("refuses when the block cannot be read", async () => {
    state.blockError = true;
    await expect(organisationActor({ personId: "op" }, "org")).rejects.toBeInstanceOf(Forbidden);
  });
});
