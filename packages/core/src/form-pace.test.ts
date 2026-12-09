// The pace of the web form (form-pace.ts): a person's sends per minute and at once, counted from the settings in effect.
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

vi.mock("./sending-limit", () => ({ sendingLimit: async () => 30 }));
const { admitFormSend, FORM_SENDS_AT_ONCE, slowDown } = await import("./form-pace");

const person = (id: string): Actor => ({ personId: id, workspaceId: "w", role: "member" } as Actor);

describe("the pace of the web form", () => {
  it("does not pace the demo, whose visitors all act as the same people", async () => {
    const { DEMO_WORKSPACE_ID } = await import("./team");
    const visitor = { personId: "d", workspaceId: DEMO_WORKSPACE_ID, role: "member" } as Actor;
    for (let i = 0; i < 100; i++) expect((await admitFormSend(visitor, () => 1_000_000)).ok).toBe(true);
  });

  it("lets a person send 30 values a minute and refuses the next with the seconds to wait", async () => {
    let t = 1_000_000;
    for (let i = 0; i < 30; i++) { const r = await admitFormSend(person("a"), () => t); expect(r.ok).toBe(true); if (r.ok) r.done(); t += 1000; }
    const refused = await admitFormSend(person("a"), () => t);
    expect(refused).toEqual({ ok: false, retryAfter: 30, message: "Slow down a little: try again in 30 seconds." });
    // A refused send counts for nothing: once the oldest has left the minute, one more is let in.
    const later = await admitFormSend(person("a"), () => t + 31_000);
    expect(later.ok).toBe(true);
  });

  it("holds the sends under way at once to two per person, and another person is not held", async () => {
    const t = () => 5_000_000;
    const first = await admitFormSend(person("b"), t), second = await admitFormSend(person("b"), t);
    expect(first.ok && second.ok).toBe(true);
    expect(FORM_SENDS_AT_ONCE).toBe(2);
    expect(await admitFormSend(person("b"), t)).toMatchObject({ ok: false, message: slowDown(2) });
    expect((await admitFormSend(person("c"), t)).ok).toBe(true);
    if (first.ok) { first.done(); first.done(); }
    expect((await admitFormSend(person("b"), t)).ok).toBe(true);
  });
});
