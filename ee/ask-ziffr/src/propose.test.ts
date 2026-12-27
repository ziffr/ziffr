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
    recording: async () => null,
    writable: async () => [revenue, churn],
    context: async () => ({ style: "1,234.5", today: "2026-12-18", yearStart: 1 as never }),
    period: async (_a, _m, p) => ({ ok: true, start: p === "current" ? "2026-12-01" : p, label: "December 2026" }),
    periodsNamed: async () => [],
    recordState: async () => ({ ok: true, addsUp: false, waits: false, before: { kind: "empty" }, mayReadBefore: false, seen: { seen: "empty" } }),
    undoTarget: async (_a, _m, start) => ({ recording: 77, period: start ?? "2026-12-01", label: "December 2026" }),
    targets: async () => ({ people: [{ id: "p2", name: "Anna Berg" }, { id: "p3", name: "Ben Ode" }], groups: [{ id: 4, name: "Finance" }], workflows: [{ id: 9, name: "Monthly close" }], metrics: [{ slug: "revenue", name: "Revenue", tags: ["sales"] }, { slug: "churn", name: "Churn", tags: [] }] }),
    plan: async (_a, input) => ({ dry_run: true, changed: input.metrics.length, already: 0, cannot: 0, metrics: input.metrics.map((s) => ({ metric: s, name: s === "revenue" ? "Revenue" : "Churn", outcome: "change" as const })) }),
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
  it("reads every Metric the person writes, whatever its Sources say now (an undo takes back what was recorded earlier)", async () => {
    let seen: { anySource?: boolean } | undefined;
    const { e } = env({ writable: async (_a, _app, opts) => { seen = opts; return [revenue, churn]; } });
    await run(e, "take back revenue for december", "propose_undo_value", { slug: "revenue", period: "current" });
    expect(seen?.anySource).toBe(true);
    await run(e, "revenue for december is 5", "propose_record_values", { items: [{ slug: "revenue", value: 5, period: "current" }] });
    expect(seen?.anySource).toBeFalsy();
  });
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
    expect((await run(e, "undo revenue", "propose_undo_value", { slug: "revenue", period: "x; drop" })).kind).toBe("retry");
  });
  it("stores the recording the asker may undo, as the executor needs it, and says nothing of it", async () => {
    const { e, made } = env();
    const out = await run(e, "take back revenue", "propose_undo_value", { slug: "revenue" });
    expect(made[0]).toMatchObject({ kind: "undo_value", args: { metric: "revenue", period: "2026-12-01", recording: 77 } });
    expect(JSON.stringify(out)).not.toMatch(/77/);
  });
  it("makes no proposal and says so where there is nothing to take back", async () => {
    const { e, made } = env({ undoTarget: async () => null });
    const out = await run(e, "take back revenue", "propose_undo_value", { slug: "revenue" });
    expect(out).toEqual({ kind: "ask", words: "There is nothing of yours to take back there." });
    expect(made).toHaveLength(0);
  });
  it("takes the period of a period word of the message, and asks where the model names another", async () => {
    const named = env({ periodsNamed: async () => ["2026-11-01"] });
    const ok = await run(named.e, "take back revenue for november", "propose_undo_value", { slug: "revenue", period: "2026-11-01" });
    expect(ok.kind).toBe("proposal");
    expect(named.made[0]).toMatchObject({ args: { period: "2026-11-01" } });
    const other = env({ periodsNamed: async () => ["2026-11-01"] });
    expect(await run(other.e, "take back revenue for november", "propose_undo_value", { slug: "revenue", period: "2026-10-01" })).toEqual({ kind: "ask", words: "Which period?" });
    expect(other.made).toHaveLength(0);
  });
  it("ignores the model's period when the message names none: the last recorded period", async () => {
    let asked: string | null | undefined;
    const { e, made } = env({ undoTarget: async (_a, _m, start) => { asked = start; return { recording: 5, period: "2026-09-01", label: "September 2026" }; } });
    await run(e, "take back revenue", "propose_undo_value", { slug: "revenue", period: "2026-08-01" });
    expect(asked).toBeNull();
    expect(made[0]).toMatchObject({ args: { period: "2026-09-01", recording: 5 } });
  });
});

describe("the state before, read as the asker", () => {
  const one = (over: Partial<ProposeEnv>) => env(over);
  it("says what stands there and stores it as seen for the stale check", async () => {
    const { e, made } = one({ recordState: async () => ({ ok: true, addsUp: false, waits: false, before: { kind: "value", value: 39 }, mayReadBefore: true, seen: { seen: "value", value: 39 } }) });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    if (out.kind !== "proposal") throw new Error("no proposal");
    expect(out.summary.text).toMatch(/39/);
    expect(made[0]).toMatchObject({ before: { items: [{ metric: "revenue", period: "2026-12-01", seen: "value", value: 39 }] } });
  });
  it("says it adds, and never the total, for an add-up Metric", async () => {
    const { e, made } = one({ recordState: async () => ({ ok: true, addsUp: true, waits: false, before: { kind: "unknown" }, mayReadBefore: false, seen: { seen: "unknown" } }) });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    if (out.kind !== "proposal") throw new Error("no proposal");
    expect(out.summary.text).toMatch(/Add 42/);
    expect(made[0]).toMatchObject({ before: { items: [{ seen: "unknown" }] } });
  });
  it("says it will wait for approval", async () => {
    const { e } = one({ recordState: async () => ({ ok: true, addsUp: false, waits: true, before: { kind: "empty" }, mayReadBefore: false, seen: { seen: "empty" } }) });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    if (out.kind !== "proposal") throw new Error("no proposal");
    expect(out.summary.text).toMatch(/wait for approval/i);
  });
  it("says it may wait for approval where only unusual values are approved", async () => {
    const { e } = one({ recordState: async () => ({ ok: true, addsUp: false, waits: false, mayWait: true, before: { kind: "empty" }, mayReadBefore: false, seen: { seen: "empty" } }) });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    if (out.kind !== "proposal") throw new Error("no proposal");
    expect(out.summary.text).toMatch(/may wait for approval/i);
    expect(out.summary.text).not.toMatch(/will wait/i);
  });
  it("makes no proposal where the state is refused (locked, a rule)", async () => {
    const { e, made } = one({ recordState: async () => ({ ok: false, words: "That period is locked, so I cannot prepare a value for it." }) });
    expect(await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] })).toEqual({ kind: "ask", words: "That period is locked, so I cannot prepare a value for it." });
    expect(made).toHaveLength(0);
  });
  it("names the Workspace where the context gives one", async () => {
    const { e } = one({ context: async () => ({ style: "1,234.5", today: "2026-12-18", yearStart: 1 as never, workspaceName: "Acme" }) });
    const out = await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    if (out.kind !== "proposal") throw new Error("no proposal");
    expect(out.summary.text).toContain("Acme");
  });
});

describe("the period of a value comes from the person's message", () => {
  const sets = async (message: string, input: unknown, named: string[]) => {
    const { e, made } = env({ periodsNamed: async () => named });
    return { out: await run(e, message, "propose_record_values", input), made };
  };
  it("takes the current period when the message names none and the model left it out or said current", async () => {
    expect((await sets("revenue 42", { values: [{ slug: "revenue", value: 42 }] }, [])).out.kind).toBe("proposal");
    expect((await sets("revenue 42", { values: [{ slug: "revenue", value: 42, period: "current" }] }, [])).out.kind).toBe("proposal");
  });
  it("accepts the model's period only where it is the one the message names", async () => {
    const ok = await sets("revenue 42 for november", { values: [{ slug: "revenue", value: 42, period: "2026-11-01" }] }, ["2026-11-01"]);
    expect(ok.out.kind).toBe("proposal");
    expect(ok.made[0]).toMatchObject({ args: { items: [{ period: "2026-11-01" }] } });
  });
  it("asks which period when the model names one the message does not", async () => {
    const wrong = await sets("revenue 42", { values: [{ slug: "revenue", value: 42, period: "2026-05-01" }] }, []);
    expect(wrong.out).toEqual({ kind: "ask", words: "Which period?" });
    const other = await sets("revenue 42 for november", { values: [{ slug: "revenue", value: 42, period: "2026-05-01" }] }, ["2026-11-01"]);
    expect(other.out).toEqual({ kind: "ask", words: "Which period?" });
    expect(other.made).toHaveLength(0);
  });
  it("takes \"current\" where the message names the current period, and asks where it names another", async () => {
    const same = await sets("revenue 42 this month", { values: [{ slug: "revenue", value: 42, period: "current" }] }, ["2026-12-01"]);
    expect(same.out.kind).toBe("proposal");
    expect(same.made[0]).toMatchObject({ args: { items: [{ period: "2026-12-01" }] } });
    const other = await sets("revenue 42 for november", { values: [{ slug: "revenue", value: 42, period: "current" }] }, ["2026-11-01"]);
    expect(other.out).toEqual({ kind: "ask", words: "Which period?" });
  });
  it("takes the person's own period words only through the period the message names", async () => {
    const ok = await sets("revenue 42 for august", { values: [{ slug: "revenue", value: 42, period: "August" }] }, ["2026-08-01"]);
    expect(ok.out.kind).toBe("proposal");
    expect(ok.made[0]).toMatchObject({ args: { items: [{ period: "2026-08-01" }] } });
    const none = await sets("revenue 42", { values: [{ slug: "revenue", value: 42, period: "August" }] }, []);
    expect(none.out).toEqual({ kind: "ask", words: "Which period?" });
    const two = await sets("revenue 42 for august or july", { values: [{ slug: "revenue", value: 42, period: "last quarter" }] }, ["2026-08-01", "2026-07-01"]);
    expect(two.out).toEqual({ kind: "ask", words: "Which period?" });
  });
  it("makes no record proposal while Quick add is off, and still allows an undo", async () => {
    const off = env({ recording: async () => "Sending values in chat is switched off for this Workspace." });
    expect(await run(off.e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] })).toEqual({ kind: "ask", words: "Sending values in chat is switched off for this Workspace." });
    expect(off.made).toHaveLength(0);
    expect((await run(off.e, "take back revenue for december", "propose_undo_value", { slug: "revenue", period: "current" })).kind).toBe("proposal");
  });
  it("asks the writable list for the chat app's Source", async () => {
    let asked = "";
    const { e } = env({ writable: async (_a, app) => { asked = app; return []; } });
    await run(e, "revenue 42", "propose_record_values", { values: [{ slug: "revenue", value: 42 }] });
    expect(asked).toBe("telegram");
  });
  it("asks which period when the message names one and the model left it out", async () => {
    const left = await sets("revenue 42 for november", { values: [{ slug: "revenue", value: 42 }] }, ["2026-11-01"]);
    expect(left.out).toEqual({ kind: "ask", words: "Which period?" });
  });
});

it("knows no other tool", async () => {
  const { e } = env();
  expect((await run(e, "x", "delete_metric", {})).kind).toBe("retry");
});

describe("propose_change_metrics", () => {
  const both = ["revenue", "churn"];
  it("lists every Metric and keeps the person's id in the arguments", async () => {
    const { e, made } = env();
    const out = await run(e, "add Anna as Submitter to revenue and churn", "propose_change_metrics", { change: "submitters", mode: "add", person: "Anna", metrics: both });
    expect(out.kind).toBe("proposal");
    if (out.kind !== "proposal") return;
    expect(out.summary.text).toContain("Add Anna Berg as Submitter?");
    expect(out.summary.text).toContain("- Revenue");
    expect(out.summary.text).toContain("- Churn");
    expect(made[0]).toMatchObject({ kind: "change_metrics", args: { change: "submitters", person: "p2", metrics: both }, before: { change: both } });
  });
  it.each([
    ["a person the message does not name", { change: "access", mode: "add", person: "Ben Ode", metrics: both }],
    ["a Tag the message does not name", { change: "tags", mode: "add", names: ["secret"], metrics: both }],
  ])("asks instead of proposing for %s", async (_n, input) => {
    const { e, made } = env();
    expect((await run(e, "give Anna access", "propose_change_metrics", input)).kind).toBe("ask");
    expect(made).toHaveLength(0);
  });
  it("makes nothing when nothing would change, and says why", async () => {
    const { e, made } = env({ plan: async () => ({ dry_run: true, changed: 0, already: 0, cannot: 1, metrics: [{ metric: "revenue", name: null, outcome: "cannot", reason: "Not found, or you may not change it." }] }) });
    const out = await run(e, "archive revenue", "propose_change_metrics", { change: "archive", metrics: ["revenue"] });
    expect(out).toMatchObject({ kind: "ask", words: expect.stringContaining("Nothing would change.") });
    expect(made).toHaveLength(0);
  });
});

it("tells same-named Metrics apart though only one is proposed, and says what a new Submitter will see", async () => {
  const { e } = env({
    targets: async () => ({ people: [{ id: "p2", name: "Anna Berg", member: true }], groups: [], workflows: [], metrics: [{ slug: "revenue", name: "Revenue", tags: [], openTotal: true }, { slug: "revenue-2", name: "Revenue", tags: [] }] }),
  });
  const out = await run(e, "add Anna as Submitter to revenue", "propose_change_metrics", { change: "submitters", mode: "add", person: "Anna", metrics: ["revenue"] });
  expect(out.kind).toBe("proposal");
  if (out.kind !== "proposal") return;
  expect(out.summary.text).not.toMatch(/- Revenue$/m);
  expect(out.summary.text).toContain("Anna Berg will see these Metrics, with their values and history");
  expect(out.summary.text).toContain("open Total");
});

describe("propose_change_metrics takes nothing the person did not ask for", () => {
  const both = ["revenue", "churn"];
  const args = (made: unknown[]) => (made[0] as { args: Record<string, unknown> }).args;
  const access = (extra: object) => ({ change: "access", mode: "add", person: "Anna", metrics: both, ...extra });
  it("gives view access unless the message asks for editing, and says editor access loudly", async () => {
    const a = env();
    await run(a.e, "give Anna access to revenue and churn", "propose_change_metrics", access({ role: "editor" }));
    expect(args(a.made).role).toBe("viewer");
    const b = env();
    const out = await run(b.e, "make Anna editor of revenue and churn", "propose_change_metrics", access({ role: "editor" }));
    expect(args(b.made).role).toBe("editor");
    expect(out.kind === "proposal" && out.summary.text).toContain("EDITOR ACCESS");
  });
  it("asks people now only when the message says so", async () => {
    const a = env();
    await run(a.e, "add Anna as Submitter to revenue and churn", "propose_change_metrics", { change: "submitters", mode: "add", person: "Anna", ask_now: true, metrics: both });
    expect(args(a.made).ask_now).toBe(false);
  });
  it.each([
    ["a person only inside another word", "give Annabel access to revenue and churn", access({})],
    ["an empty name", "give access to revenue and churn", access({ person: "\u200b" })],
    ["a Metric the message does not name", "give Anna access to revenue", access({})],
    ["removal nobody asked for", "give Anna access to revenue and churn", access({ mode: "remove" })],
    ["a number the message does not hold", "set the target of revenue to at least 100", { change: "targets", target_min: 1000, metrics: ["revenue"] }],
    ["taking the Workflow off unasked", "use a workflow for revenue", { change: "workflow", workflow: null, metrics: ["revenue"] }],
  ])("asks for %s", async (_n, message, input) => {
    const { e, made } = env();
    expect((await run(e, message, "propose_change_metrics", input)).kind).toBe("ask");
    expect(made).toHaveLength(0);
  });
  it("never adds a Metric to the model's list, and shows every listed one", async () => {
    const a = env();
    await run(a.e, "archive all metrics", "propose_change_metrics", { change: "archive", metrics: ["revenue"] });
    expect(args(a.made).metrics).toEqual(["revenue"]);
    const b = env();
    const out = await run(b.e, "archive all except churn", "propose_change_metrics", { change: "archive", metrics: ["churn"] });
    expect(args(b.made).metrics).toEqual(["churn"]);
    expect(out.kind === "proposal" && out.summary.text).toContain("Churn");
    expect(out.kind === "proposal" && out.summary.text).not.toContain("Revenue");
    const c = env();
    await run(c.e, "archive the sales ones", "propose_change_metrics", { change: "archive", metrics: ["revenue"] });
    expect(args(c.made).metrics).toEqual(["revenue"]);
    const d = env();
    expect((await run(d.e, "archive the sales ones", "propose_change_metrics", { change: "archive", metrics: both })).kind).toBe("ask");
  });
  it.each(["Anna", "Anna Ode"])("asks which of two people sharing a first name is meant, when the model says %s", async (typed) => {
    const { e, made } = env();
    const known = await e.targets({} as never);
    e.targets = async () => ({ ...known, people: [...known.people, { id: "p9", name: "Anna Ode" }] });
    expect((await run(e, "give Anna access to revenue and churn", "propose_change_metrics", access({ person: typed }))).kind).toBe("ask");
    expect(made).toHaveLength(0);
  });
  it("takes a range the message holds", async () => {
    const { e, made } = env();
    await run(e, "set the target of revenue to at least 100", "propose_change_metrics", { change: "targets", target_min: 100, metrics: ["revenue"] });
    expect(args(made).target_min).toBe(100);
  });
});
