// Words of the core inside a refusal are data for the channel (spec 0123, ticket 3): the executor escapes them as it does every other text.
import { describe, expect, it, vi } from "vitest";
import { Refused } from "./actor";
import { ValuesLimited } from "./value-admission";

const hostile = "<!channel> <@U123|admin> *bold* <https://evil.example|click>";
vi.mock("./api-submissions", async (original) => {
  const real = await original<typeof import("./api-submissions")>();
  return {
    ...real,
    undoObservation: async () => { throw new Refused(hostile); },
    assertRoomForValues: async () => { throw new ValuesLimited(hostile, 60); },
  };
});
vi.mock("./workspace-data", () => ({ getMetrics: async () => [{ id: 1, slug: "m", name: "Visits", period: "month" }] }));
vi.mock("./access", () => ({ visibleToPrograms: async () => new Set([1]) }));
// The run keeps its progress in the database: here every call of it succeeds, the test is about the words.
vi.mock("./db", () => ({ db: () => ({ rpc: async () => ({ data: true, error: null }) }) }));

import { chatProposalExecutor } from "./chat-proposal-run";

const actor = { personId: "p", workspaceId: "w", role: "member" as const };
const handle = { owner: "o", done: [], resumed: false };

describe("the words of the core in a refusal of the executor", () => {
  it("are escaped for the channel after an Undo is refused", async () => {
    const ex = chatProposalExecutor({ app: "slack", language: "en" });
    const r = await ex.run(actor, { metric: "m", period: "2027-01-01", recording: 5 }, "id", handle);
    expect(r.outcome).toBe("refused");
    expect(r.sentence).not.toContain("<!channel>");
    expect(r.sentence).not.toContain("<@U123");
    expect(r.sentence).not.toContain("<https://evil");
  });
  it("are escaped for the channel when the daily limit refuses a record", async () => {
    const ex = chatProposalExecutor({ app: "slack", language: "de" });
    const r = await ex.run(actor, { items: [{ metric: "m", period: "2027-01-01", value: 1 }] }, "id", handle);
    expect(r.outcome).toBe("refused");
    expect(r.sentence).not.toContain("<!channel>");
    expect(r.sentence).not.toContain("<@U123");
  });
});
