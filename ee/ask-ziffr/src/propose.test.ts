// The `propose_` tools (GLOSSARY: Chat Proposal; spec 0123, ticket 7) with a fake environment: untrusted model input, the number and target checks,
// Ziffr's own summary, the switch and the fixed tool result. No database, no network.
import { describe, expect, it } from "vitest";
import type { Actor } from "../../../packages/core/src/actor";
import { PROPOSAL_PREPARED, propose, type ProposeEnv, type ProposalSource, type WritableMetric } from "./propose";

const actor = { personId: "p1", workspaceId: "w1", role: "member" } as Actor;
const source: ProposalSource = { app: "telegram", conversationId: "c1", messageId: "m1" };
const unit = { unit: "EUR", unit_position: "after" as const, decimals: 0 };
const revenue: WritableMetric = { slug: "revenue", name: "Revenue", otherNames: ["Sales"], percent: false, unit };
const churn: WritableMetric = { slug: "churn", name: "Churn", otherNames: [], percent: true, unit: { unit: "%", unit_position: "after", decimals: 1 } };

function env(over: Partial<ProposeEnv> = {}) {
  const made: unknown[] = [];
  const e: ProposeEnv = {
    chatWrites: async () => null,
    writable: async () => [revenue, churn],
    context: async () => ({ style: "1,234.5", today: "2026-12-18", yearStart: 1 as never }),
    period: async (_a, _m, p) => ({ ok: true, start: p === "current" ? "2026-12-01" : p, label: "December 2026" }),
    recordingId: async () => null,
    create: async (_a, input) => { made.push(input); return { ok: true, id: "prop-1" }; },
    ...over,
  };
  return { e, made };
}
const run = (e: ProposeEnv, message: string, name: string, input: unknown) => propose(e, actor, source, message, "en", name, input);

describe("propose_record_values", () => {
  it("makes a Chat Proposal from numbers the person typed, with Ziffr's own summary and a fixed tool result", async () => {
    const { e, made } = env();
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    expect(out.kind).toBe("proposal");
    if (out.kind !== "proposal") return;
    expect(out.result).toBe(PROPOSAL_PREPARED);
    expect(out.result).not.toMatch(/42|prop-1|Revenue/);
    expect(out.summary.text).toContain("42");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ app: "telegram", conversationId: "c1", sourceMessageId: "m1", kind: "record_values", values: 1 });
  });
  it("refuses a number that is not in the person's message, before anything is made", async () => {
    const { e, made } = env();
    const out = await run(e, "record revenue for me", "propose_record_values", { values: [{ slug: "revenue", value: 1000000 }] });
    expect(out.kind).toBe("ask");
    expect(made).toHaveLength(0);
  });
  it("treats a Metric the asker may not write as not found", async () => {
    const { e, made } = env();
    const out = await run(e, "payroll 42", "propose_record_values", { values: [{ slug: "payroll", value: 42 }] });
    expect(out).toEqual({ kind: "retry", result: "That Metric was not found." });
    expect(made).toHaveLength(0);
  });
  it.each([
    ["no values", {}],
    ["empty list", { values: [] }],
    ["not an object", "revenue"],
    ["slug with a quote", { values: [{ slug: "revenue' or 1=1", value: 42 }] }],
    ["both slug and words", { values: [{ slug: "revenue", metric_words: "Revenue", value: 42 }] }],
    ["NaN value", { values: [{ slug: "revenue", value: Number.NaN }] }],
    ["string value", { values: [{ slug: "revenue", value: "42" }] }],
    ["a breakdown", { values: [{ slug: "revenue", value: 42, breakdown: { a: 1 } }] }],
    ["a bad period", { values: [{ slug: "revenue", value: 42, period: "2026-1-1; drop" }] }],
    ["too long words", { values: [{ metric_words: "x".repeat(300), value: 42 }] }],
  ])("asks the model to retry on bad input: %s", async (_n, input) => {
    const { e, made } = env();
    const out = await run(e, "revenue 42", "propose_record_values", input);
    expect(out.kind).toBe("retry");
    expect(made).toHaveLength(0);
  });
  it("cuts too many values with Ziffr's own words", async () => {
    const { e } = env();
    const values = Array.from({ length: 50 }, () => ({ slug: "revenue", value: 1 }));
    expect((await run(e, "revenue 1", "propose_record_values", { values })).kind).toBe("ask");
  });
  it("resolves a Metric by its Other Name, only when exactly one matches", async () => {
    const { e } = env();
    expect((await run(e, "sales 42", "propose_record_values", { values: [{ metric_words: "sales", value: 42 }] })).kind).toBe("proposal");
    expect((await run(e, "sales 42", "propose_record_values", { values: [{ metric_words: "unknown", value: 42 }] })).kind).toBe("retry");
  });
  it("does nothing while chat writes are off", async () => {
    const { e, made } = env({ chatWrites: async () => "Chat writes are off." });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    expect(out).toEqual({ kind: "ask", words: "Chat writes are off." });
    expect(made).toHaveLength(0);
  });
  it("passes a refusal of the core (a cap) on as words", async () => {
    const { e } = env({ create: async () => ({ ok: false, words: "Too many today." }) });
    expect(await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] })).toEqual({ kind: "ask", words: "Too many today." });
  });
});

describe("propose_undo_value", () => {
  it("proposes an undo when the person named the Metric in this message", async () => {
    const { e, made } = env();
    const out = await run(e, "take back revenue for december", "propose_undo_value", { slug: "revenue", period: "current" });
    expect(out.kind).toBe("proposal");
    expect(made[0]).toMatchObject({ kind: "undo_value", values: 1 });
  });
  it("asks which Metric when the message does not name it", async () => {
    const { e, made } = env();
    const out = await run(e, "take it back", "propose_undo_value", { slug: "revenue", period: "current" });
    expect(out).toEqual({ kind: "ask", words: "Which Metric?" });
    expect(made).toHaveLength(0);
  });
  it("is not found for a Metric the asker may not write, and retries on bad input", async () => {
    const { e } = env();
    expect((await run(e, "undo payroll", "propose_undo_value", { slug: "payroll", period: "current" })).kind).toBe("retry");
    expect((await run(e, "undo revenue", "propose_undo_value", { slug: "revenue" })).kind).toBe("retry");
  });
});

it("knows no other tool", async () => {
  const { e } = env();
  expect((await run(e, "x", "delete_metric", {})).kind).toBe("retry");
});
