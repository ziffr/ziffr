// Billing in Workspace settings (spec 0081, GLOSSARY: Billing Owner): the actions refuse a Member, an Admin and a Guest in
// the core's words, refuse a wrong id before the core is asked, and move billing only by consent. The demo refuses every
// write in the demo's own table (app/demo-read-only.db.test.ts).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { billingOwnerOf } from "@ziffr/core/billing-owner";
import { workspace } from "@ziffr/core/test/db-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
const acting: { actor: Actor | null } = { actor: null };
vi.mock("@/lib/viewer", () => ({ currentActor: async () => acting.actor }));
import { acceptBillingOffer, declineBillingOffer, offerBillingTo, takeOverBilling, withdrawBillingOffer } from "./billing-actions";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("Billing actions", () => {
  it("refuse a Member, an Admin and a Guest", async () => {
    const w = await workspace("Billing actions"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    for (const actor of [w.actor(await w.person("member"), "member"), w.actor(await w.person("admin"), "admin"), w.actor(await w.person("guest"), "guest")]) {
      acting.actor = actor;
      for (const a of [await offerBillingTo(owner), await takeOverBilling(), await acceptBillingOffer(), await withdrawBillingOffer()]) expect(a).toEqual({ error: expect.any(String) });
      expect(await declineBillingOffer()).toEqual({ error: "Billing was not offered to you." });
    }
  });

  it("refuse a wrong id, and move billing only by consent", async () => {
    const w = await workspace("Billing consent"); cleanups.push(w.cleanup);
    // Real person ids are uuids; the action refuses any other shape before the core is asked.
    const sara = await w.person("owner", { id: randomUUID() }); const ola = await w.person("owner", { id: randomUUID() });
    acting.actor = w.actor(sara, "owner");
    expect(await offerBillingTo("not-an-id")).toEqual({ error: "Choose an Owner." });
    // Another Owner may not take over while Sara pays.
    acting.actor = w.actor(ola, "owner");
    expect(await takeOverBilling()).toEqual({ error: "Only the Billing Owner offers billing." });
    expect(await billingOwnerOf(w.id)).toBe(sara);
    // An offer changes nothing until accepted; it can be declined.
    acting.actor = w.actor(sara, "owner");
    expect(await offerBillingTo(ola)).toBeUndefined();
    expect(await billingOwnerOf(w.id)).toBe(sara);
    acting.actor = w.actor(ola, "owner");
    expect(await declineBillingOffer()).toBeUndefined();
    acting.actor = w.actor(sara, "owner");
    await offerBillingTo(ola); expect(await withdrawBillingOffer()).toBeUndefined();
    await offerBillingTo(ola);
    acting.actor = w.actor(ola, "owner");
    expect(await acceptBillingOffer()).toBeUndefined();
    expect(await billingOwnerOf(w.id)).toBe(ola);
  });
});
