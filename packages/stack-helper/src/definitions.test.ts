// Moving definitions fails closed: no safeguard is lost and the person reads what changes.
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Question } from "./context.js";
import { applyDefinitions, clean, mergedSteps, weakerApproval } from "./definitions.js";

const approve = (values = "every", nobody_else = "self-check") => ({ type: "approve", approvers: [], values, nobody_else });
const item = (text: string, read_group?: number) => ({ type: "checklist", id: text, kind: "tick", text, ...(read_group ? { read_group } : {}) });
const check = (change_pct: number) => ({ type: "check", change_pct, outside_target: false });

describe("Checklist Items kept to a Group", () => {
  it("does not add one the destination has no item for", () => {
    const out = mergedSteps({ steps: [item("secret", 3)] }, { steps: [] });
    expect(out.steps).toEqual([]);
    expect(out.left.join()).toContain("kept to a Group");
  });
  it("leaves an open destination item as it is, and keeps the destination's own Group", () => {
    const open = { ...item("secret"), id: "d", day: 1 };
    expect(mergedSteps({ steps: [{ ...item("secret", 3), day: 5 }] }, { steps: [open] }).steps).toEqual([open]);
    const kept = mergedSteps({ steps: [{ ...item("secret", 3), day: 5 }] }, { steps: [item("secret", 9)] });
    expect(kept.steps).toMatchObject([{ read_group: 9, day: 5 }]);
    expect(kept.left).toEqual([]);
  });
});

describe("Approval", () => {
  it("keeps the destination's Approve, Tell, check and other items", () => {
    const to = { steps: [check(10), approve("unusual"), item("own"), { type: "tell", people: [1], groups: [] }] };
    const out = mergedSteps({ steps: [check(90), { type: "publish", lock: false }] }, to);
    expect(out.steps.map((s) => s.type)).toEqual(["check", "approve", "publish", "tell", "checklist"]);
    expect(out.steps[0]).toEqual(check(10));
    expect(out.left.join()).toContain("has no Approve step");
  });
  it("refuses a reassignment to a weaker or unreadable Workflow", () => {
    const w = (id: number, name: string, ...steps: object[]) => ({ id, name, steps });
    const now = w(1, "Now", check(10), approve("unusual"));
    for (const next of [w(2, "Next"), w(2, "Next", check(50), approve("unusual"))]) expect(weakerApproval({ id: 1 }, "Next", [now, next])).toContain("Approval");
    expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", approve()), w(2, "Next", approve("unusual"))])).toBeDefined();
    expect(weakerApproval({ id: 7 }, "Next", [now])).toContain("cannot be read");
    expect(weakerApproval({ id: 1 }, "Next", [now, w(2, "Next", check(10), approve("unusual"))])).toBeUndefined();
    expect(weakerApproval(null, "Next", [])).toBeUndefined();
  });
});

describe("text from a Ziffr", () => {
  it("loses unseen characters and is cut", () => {
    expect(clean({ name: "a\u202eb\n", long: "x".repeat(5000) })).toEqual({ name: expect.not.stringContaining("\u202e"), long: "x".repeat(1000) });
  });
});

const servers: Server[] = [];
afterAll(() => servers.forEach((s) => s.close()));
async function ziffr(data: Record<string, unknown>, written: string[]): Promise<string> {
  const server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]!.replace("/api/v1", "");
    if (req.method !== "GET") written.push(`${req.method} ${path}`);
    res.setHeader("content-type", "application/json");
    const found = data[path];
    res.end(JSON.stringify(found ?? { items: [], next_cursor: null }));
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

describe("the question before writing", () => {
  it("shows old and new, names what is left out, and writes nothing on a no", async () => {
    const metric = (more: object) => ({ slug: "rev", name: "Revenue", description: "d", workflow: null, formula: null, kind: "number", tags: [], sources: [], derived: false, archived: false, ...more });
    const kept = metric({ slug: "pay", name: "Pay", retention: { keep_months: 12, then: "delete" } });
    const written: string[] = [];
    const side = (metrics: ReturnType<typeof metric>[]) => Object.fromEntries([["/themes", { themes: [] }], ["/view-designs", { view_designs: [] }], ["/metrics", { items: metrics, next_cursor: null }], ...metrics.map((m) => [`/metrics/${m.slug}`, m])]);
    const from = await ziffr(side([metric({ target_min: 9 }), kept]), written);
    const to = await ziffr(side([metric({ target_min: 5 })]), written);
    const asked: Question[] = [];
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    const answer = await applyDefinitions({ settings, ask: async (q) => (asked.push(q), false) }, "dev", "live");
    const text = asked[0]!.lines.join("\n");
    expect(text).toContain("target_min: 5 -> 9");
    expect(text).toContain("Retention");
    expect(answer.done).toBe(false);
    expect(written.filter((w) => !w.includes("/setups/check"))).toEqual([]);
  });
});
