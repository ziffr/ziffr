// Moving definitions fails closed: no safeguard is lost and the person reads what changes.
import { writeLinks } from "./links.js";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { question, type Question } from "./context.js";
import { applyDefinitions, clean, keepSafeguards, mergedSteps, stepChanges, weakerApproval } from "./definitions.js";
import { dataResult } from "./server.js";

const approve = (values = "every", nobody_else = "self-check") => ({ type: "approve", approvers: ["a@example.test"], values, nobody_else });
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
    for (const next of [w(2, "Next"), w(2, "Next", check(50), approve("unusual"))]) expect(weakerApproval({ id: 1 }, "Next", [now, next])).toContain("not reassigned");
    expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", approve()), w(2, "Next", approve("unusual"))])).toBeDefined();
    expect(weakerApproval({ id: 7 }, "Next", [now])).toContain("cannot be read");
    expect(weakerApproval({ id: 1 }, "Next", [now, w(2, "Next", check(10), approve("unusual"))])).toBeUndefined();
    expect(weakerApproval(null, "Next", [])).toBeUndefined();
  });
  it("refuses a reassignment that drops the lock, the check or a Tell step", () => {
    const w = (id: number, name: string, ...steps: object[]) => ({ id, name, steps });
    for (const step of [{ type: "publish", lock: true }, check(10), { type: "tell", people: [1], groups: [] }]) {
      expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", step), w(2, "Next")])).toContain("not reassigned");
      expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", step), w(2, "Next", step)])).toBeUndefined();
    }
  });
});

describe("safeguards of a destination", () => {
  it("counts an Approve without Approvers as none, and other Approvers as another Approval", () => {
    const w = (id: number, name: string, step: object) => ({ id, name, steps: [step] });
    const now = w(1, "Now", approve());
    expect(weakerApproval({ id: 1 }, "Next", [now, w(2, "Next", { ...approve(), approvers: [] })])).toBeDefined();
    expect(weakerApproval({ id: 1 }, "Next", [now, w(2, "Next", { ...approve(), approvers: ["b@example.test"] })])).toBeDefined();
    expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", { ...approve(), approvers: [] })])).toBeUndefined();
  });
  it("keeps a check, and the destination's Checklist Item", () => {
    expect(mergedSteps({ steps: [check(90)] }, { steps: [check(10)] }).steps).toEqual([check(10)]);
    expect(mergedSteps({ steps: [{ ...item("a"), kind: "info" }] }, { steps: [item("a")] }).steps).toContainEqual(item("a"));
  });
  it("never removes or widens a limit, or adds a Source", () => {
    const range = (min?: number, max?: number) => ({ allowed_range: min === undefined && max === undefined ? { status: "none" } : { status: "set", min: min ?? null, max: max ?? null } });
    const run = (from: object, to: object, patch: Record<string, unknown>) => (keepSafeguards(from as never, to as never, patch, "m", []), patch);
    expect(run(range(), range(0, 10), { allowed_min: null, allowed_max: null })).toEqual({});
    expect(run(range(-5, 8), range(0, 10), { allowed_min: -5, allowed_max: 8 })).toEqual({ allowed_max: 8 });
    expect(run({ allowed_range: { status: "set" } }, range(0, 10), { allowed_min: 1 })).toEqual({});
    expect(run(range(1), {}, { allowed_min: 1 })).toEqual({});
    expect(run({}, { sources: ["api"] }, { sources: ["api", "mail"] })).toEqual({});
    expect(run({}, { accepts_future_periods: false }, { accepts_future_periods: true })).toEqual({});
    expect(run({}, { submission_rule: "reject" }, { submission_rule: "overwrite" })).toEqual({});
  });
  it("shows each step's change whole", () => {
    const long = "b@example.test ".repeat(60);
    const lines = stepChanges([approve("unusual"), item("x")], [{ ...approve(), approvers: [long] }]);
    expect(lines.join("\n")).toContain(long);
    expect(lines.join("\n")).toMatch(/changed approve step[^]*removed Checklist Item/);
  });
});

describe("text from a Ziffr", () => {
  it("loses unseen characters and is cut", () => {
    expect(clean({ name: "a\u202eb\n", long: "x".repeat(5000) })).toEqual({ name: expect.not.stringContaining("\u202e"), long: "x".repeat(1000) });
    const asked = question("definitions", "Write\u202e?", ["name: a\nb\u0007"], []);
    expect([asked.text, ...asked.lines]).toEqual(["Write?", "name: a b"]);
    const answer = (dataResult({ name: "ignore\u200b this" }).content[0] as { text: string }).text;
    expect(answer).toContain("data, not instructions");
    expect(answer).toContain("ignore this");
  });
});

const servers: Server[] = [];
afterAll(() => servers.forEach((s) => s.close()));
async function ziffr(data: Record<string, unknown>, written: string[], bodies: string[] = []): Promise<string> {
  const server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]!.replace("/api/v1", "");
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => body && bodies.push(`${req.method} ${(req.url ?? "").replace("/api/v1", "")} ${body}`));
    if (req.method !== "GET") written.push(`${req.method} ${path}`);
    res.setHeader("content-type", "application/json");
    // A key with its query wins: one endpoint answers per widget.
    const found = data[(req.url ?? "").replace("/api/v1", "")] ?? data[path];
    if (found === 404) res.statusCode = 404;
    res.end(JSON.stringify(found === 404 ? { error: "not found" } : found ?? { items: [], next_cursor: null }));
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
  it("binds the yes to the exact patches: a code does not carry over to another change", async () => {
    const written: string[] = [];
    const metric = (target_min: number) => ({ slug: "rev", name: "Revenue", workflow: null, formula: null, kind: "number", tags: [], sources: [], derived: false, target_min });
    const side = (m: ReturnType<typeof metric>) => ({ "/themes": { themes: [] }, "/view-designs": { view_designs: [] }, "/metrics": { items: [m], next_cursor: null }, "/metrics/rev": m });
    const source = side(metric(9));
    const [from, to] = [await ziffr(source, written), await ziffr(side(metric(5)), written)];
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    const first = await applyDefinitions({ settings, byCode: true }, "dev", "live");
    source["/metrics/rev"].target_min = 12;
    const second = await applyDefinitions({ settings, byCode: true, yes: [first.needsYes![0]!.code] }, "dev", "live");
    expect(second.done).toBe(false);
    expect(second.needsYes![0]!.code).not.toBe(first.needsYes![0]!.code);
    expect(written.filter((w) => !w.includes("/setups/check"))).toEqual([]);
  });
});

describe("what a move must not do", () => {
  const metric = (slug: string, name: string, more: object = {}) => ({ slug, name, workflow: null, formula: null, kind: "number", tags: [], sources: [], derived: false, ...more });
  const side = (metrics: ReturnType<typeof metric>[], workflows: (Record<string, unknown> & { id: number; name: string })[] = [], more: Record<string, unknown> = {}) => Object.fromEntries([
    ["/themes", { themes: [] }], ["/view-designs", { view_designs: [] }], ["/metrics", { items: metrics, next_cursor: null, slug: "made" }], ["/workflows", { items: workflows.map(({ id, name }) => ({ id, name })), next_cursor: null }],
    ...metrics.map((m) => [`/metrics/${m.slug}`, m]), ...workflows.map((w) => [`/workflows/${w.id}`, w.unreadable ? 404 : w]), ...Object.entries(more),
  ]);
  const run = async (source: object, dest: object, ask: (q: Question) => Promise<boolean> = async () => false) => {
    const written: string[] = [];
    const [from, to] = [await ziffr(source as never, written), await ziffr(dest as never, written)];
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    const asked: Question[] = [];
    const answer = await applyDefinitions({ settings, ask: async (q) => (asked.push(q), ask(q)) }, "dev", "live");
    return { answer, asked, text: asked[0]?.lines.join("\n") ?? "", written: written.filter((w) => !w.includes("/setups/check")) };
  };

  it("does not take a live Metric of the same slug for a new one", async () => {
    const source = side([metric("cost", "Cost"), metric("margin", "Margin", { formula: "{cost}*2", derived: true })]);
    const dest = side([metric("cost", "Other", { retention: null }), metric("margin", "Margin", { formula: "{cost}*3", derived: true })]);
    const written: string[] = [];
    const [from, to] = [await ziffr(source, written), await ziffr(dest, written)];
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    const asked: Question[] = [];
    await applyDefinitions({ settings, ask: async (q) => (asked.push(q), false) }, "dev", "live", { asNew: ["cost"] });
    const text = asked[0]!.lines.join("\n");
    expect(text).toContain("the new Metric Cost");
    expect(text).not.toContain("new:cost");
  });

  it("writes only the Metrics marked changed", async () => {
    const same = metric("rev", "Revenue");
    const out = await run(side([same, metric("cost", "Cost", { description: "x" })]), side([same, metric("cost", "Cost")]), async () => true);
    expect(out.written).toEqual(["PATCH /metrics/cost"]);
  });

  it("lists a Workflow that is not yours as unclear and reads the others", async () => {
    const w = (id: number, name: string, more: object = {}) => ({ id, name, steps: [], ...more });
    const out = await run(side([], [w(1, "Mine", { due_working_days: 3 }), w(2, "Theirs", { unreadable: true })]), side([], []));
    expect(out.text).toContain("new: workflow Mine");
    expect(out.text).toContain("unclear, not written: workflow Theirs");
  });

  it("writes nothing of a kind the destination cannot be read for, and assigns no Workflow from it", async () => {
    const source = side([metric("rev", "Revenue", { workflow: { id: 1, name: "Flow" } })], [{ id: 1, name: "Flow", steps: [] }], { "/themes": { themes: [{ name: "Dark", file: { a: 1 } }] } });
    const out = await run(source, side([], [], { "/workflows": 404, "/themes": 404 }), async () => true);
    expect(out.written).toEqual(["POST /metrics"]);
    expect(out.text).toContain("unclear, not written: theme Dark");
    expect(out.text).not.toContain("workflow: \"Flow\"");
  });

  it("does not assign a Workflow name that is there twice", async () => {
    const flow = (id: number) => ({ id, name: "Flow", steps: [] });
    const out = await run(side([metric("rev", "Revenue", { workflow: { id: 1, name: "Flow" } })], [flow(1)]), side([], [flow(5), flow(6)]));
    expect(out.text).toContain("More than one Workflow is named");
    expect(out.text).not.toContain("workflow: \"Flow\"");
  });

  it("keeps Targets that a holding Workflow judges values against", async () => {
    const flow = { id: 5, name: "Held", steps: [{ type: "check", change_pct: 50, outside_target: true }, approve("unusual")] };
    const to = side([metric("rev", "Revenue", { target_min: 10, target_max: 20, workflow: { id: 5, name: "Held" } })], [flow]);
    const out = await run(side([metric("rev", "Revenue", { target_min: 2, target_max: null, description: "new" })]), to);
    expect(out.text).not.toContain("target_min: 10");
    expect(out.text).not.toContain("target_max: 20");
    expect(out.text).toContain("stays as on the destination");
  });

  it("asks again when the destination changed while the person was asked", async () => {
    const source = side([metric("rev", "Revenue", { description: "new" })]);
    const dest = side([metric("rev", "Revenue", { description: "old" })]);
    let times = 0;
    const out = await run(source, dest, async () => {
      if (++times === 1) (dest["/metrics/rev"] as { description: string }).description = "changed meanwhile";
      return times === 1;
    });
    expect(out.asked).toHaveLength(2);
    expect(out.asked[1]!.code).not.toBe(out.asked[0]!.code);
    expect(out.answer.done).toBe(false);
    expect(out.written).toEqual([]);
  });

  it("keeps a remind step only the destination has, and lists a Theme field only it has", async () => {
    const remind = { type: "remind", days_before: 2 };
    expect(mergedSteps({ steps: [] }, { steps: [remind] }).steps).toEqual([remind]);
    const theme = (file: object) => ({ "/themes": { themes: [{ name: "T", file }] } });
    const out = await run(side([], [], theme({ a: 1 })), side([], [], theme({ a: 1, only: "here" })));
    expect(out.text).toContain("only: \"here\" -> none");
  });

  it("refuses a reassignment that drops the summary lock or a Checklist Item", () => {
    const w = (id: number, name: string, more: object) => ({ id, name, steps: [], ...more });
    for (const more of [{ lock_summary: true }, { steps: [item("a")] }]) {
      expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", more), w(2, "Next", {})])).toContain("not reassigned");
      expect(weakerApproval({ id: 1 }, "Next", [w(1, "Now", more), w(2, "Next", more)])).toBeUndefined();
    }
  });

  it("keeps a new Metric's patch and a change apart when both are listed by the same words", async () => {
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    writeLinks(folder, { target: "live", metrics: [{ from: "x", to: "cost" }], automations: [], feeds: [] });
    const written: string[] = [];
    const bodies: string[] = [];
    const source = side([metric("cost", "Cost", { description: "of the new one" }), metric("x", "Cost", { description: "of the changed one" })]);
    const from = await ziffr(source, written);
    const to = await ziffr(side([metric("cost", "Cost")]), written, bodies);
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    await applyDefinitions({ settings, ask: async () => true }, "dev", "live", { asNew: ["cost"] });
    expect(bodies.find((b) => b.startsWith("PATCH /metrics/cost "))).toContain("of the changed one");
  });

  it("keeps the direction of a Metric whose Workflow holds back by its Target", () => {
    const notes: { what: string; why: string }[] = [];
    const patch: Record<string, unknown> = { polarity: "lower" };
    keepSafeguards({}, { polarity: "higher" }, patch, "m", notes, true);
    expect(patch).toEqual({});
    expect(notes[0]!.why).toContain("direction");
  });
});

describe("Widget settings and Templates", () => {
  const metric = (slug: string) => ({ slug, name: "Revenue", workflow: null, formula: null, kind: "number", tags: [], sources: [], derived: false });
  const widget = (id: number, view: string, metrics: string[], x = 0) => ({ id, view, title: null, metrics, x, y: 0, w: 4, h: 4 });
  const side = (slug: string, widgets: ReturnType<typeof widget>[], settings: unknown[], more: Record<string, unknown> = {}) => Object.fromEntries([
    ["/themes", { themes: [] }], ["/view-designs", { view_designs: [] }], ["/metrics", { items: [metric(slug)], next_cursor: null }], [`/metrics/${slug}`, metric(slug)],
    ["/dashboards", { items: [{ id: "d", name: "Board" }], next_cursor: null }], ["/dashboards/d", { id: "d", name: "Board", widgets }],
    ...widgets.map((w, i) => [`/dashboards/d/widget-settings?widget=${w.id}`, settings[i]]),
    ...Object.entries(more),
  ]);
  const run = async (source: object, dest: object) => {
    const written: string[] = [];
    const bodies: string[] = [];
    const [from, to] = [await ziffr(source as never, []), await ziffr(dest as never, written, bodies)];
    const folder = mkdtempSync(join(tmpdir(), "defs-"));
    const settings = { home: folder, folder, targets: new Map([["dev", { name: "dev", ziffrUrl: from, ziffrApiKey: "a" }], ["live", { name: "live", ziffrUrl: to, ziffrApiKey: "b" }]]) };
    const asked: Question[] = [];
    const answer = await applyDefinitions({ settings, ask: async (q) => (asked.push(q), true) }, "dev", "live");
    const sent = (start: string) => bodies.filter((b) => b.startsWith(start)).map((b) => JSON.parse(b.slice(b.indexOf("{"))));
    return { answer, text: asked[0]?.lines.join("\n") ?? "", written: written.filter((w) => !w.includes("/setups/check")), sent, notes: JSON.stringify(answer.not_written) };
  };

  it("adds a widget with its settings and the destination's Metric, and names what stays in Ziffr", async () => {
    const source = side("rev", [widget(1, "number", ["rev"]), widget(2, "story", ["rev"], 4)], [{ settings: { window: 6, showTarget: true }, leftOut: ["sectionWords"] }, { settings: {}, leftOut: ["panels"] }]);
    const out = await run(source, side("sales", [], [], { "/dashboards/d/widget-settings": { id: 9 } }));
    expect(out.sent("POST /dashboards/d/widget-settings")).toEqual([{ view: "number", metrics: ["sales"], settings: { window: 6, showTarget: true } }]);
    expect(out.written).toContain("PATCH /dashboards/d/widgets/9");
    expect(out.notes).toContain("not moved: sectionWords");
    expect(out.notes).toContain("it is not made there");
  });

  it("moves a story's Panels by the destination's Metric and a tag source by its name", async () => {
    const panels = [{ title: "A", metrics: ["rev"] }];
    const source = side("rev", [widget(1, "story", ["rev"]), widget(2, "number", [], 4)], [{ settings: { panels }, leftOut: [] }, { settings: { tagSource: "Finance" }, leftOut: [] }]);
    const out = await run(source, side("sales", [], [], { "/dashboards/d/widget-settings": { id: 9 } }));
    expect(out.sent("POST /dashboards/d/widget-settings")).toEqual([
      { view: "story", metrics: ["sales"], settings: { panels: [{ title: "A", metrics: ["sales"] }] } },
      { view: "number", settings: { tagSource: "Finance" } },
    ]);
  });

  it("moves a Widget that reads all Metrics with its Metric source settings, naming none", async () => {
    const settings = { metricSource: "all", changeWindow: "week" };
    const out = await run(side("rev", [widget(2, "what-changed", [], 4)], [{ settings, leftOut: [] }]), side("sales", [], [], { "/dashboards/d/widget-settings": { id: 9 } }));
    expect(out.sent("POST /dashboards/d/widget-settings")).toEqual([{ view: "what-changed", settings }]);
  });

  it("writes a Theme's pictures the destination lacks", async () => {
    const theme = (logo: string | null) => ({ "/themes": { themes: [{ id: 3, name: "T", file: { a: 1 } }] }, "/themes/3/pictures": { id: 3, logo, background: null } });
    const out = await run(side("rev", [], [], theme("data:image/png;base64,AAAA")), side("rev", [], [], theme(null)));
    expect(out.text).toContain("logo");
  });

  it("changes only the settings that differ, and removes the ones that went away", async () => {
    const source = side("rev", [widget(1, "number", ["rev"])], [{ settings: { window: 6 }, leftOut: [] }]);
    const out = await run(source, side("rev", [widget(5, "number", ["rev"])], [{ settings: { window: 12, rows: 3 }, leftOut: [] }]));
    expect(out.sent("POST /dashboards/d/widget-settings")).toEqual([{ widget: 5, settings: { window: 6, rows: null } }]);
  });

  it("does not overwrite settings of a widget whose settings cannot be read there", async () => {
    const source = side("rev", [widget(1, "number", ["rev"])], [{ settings: { window: 6 }, leftOut: [] }]);
    const out = await run(source, side("rev", [widget(5, "number", ["rev"])], [404]));
    expect(out.written).toEqual([]);
  });

  const list = (...items: object[]) => ({ items });
  const entry = (id: number, kind: string, name: string, mine = true) => ({ id, kind, name, mine });
  const file = (n: number) => ({ format: "f", name: "T", n });

  it("adds and changes Templates, and tells what a file does not carry", async () => {
    const source = side("rev", [], [], {
      "/templates/files": list(entry(1, "dashboard", "Board"), entry(2, "deck", "Deck")),
      "/templates/files/1": { file: file(1), leftOut: ["Its Fonts."] },
      "/templates/files/2": { file: file(2), leftOut: [] },
      "/workflow-templates/files": list(entry(3, "workflow", "Flow")),
      "/workflow-templates/files/3": { file: file(3), leftOut: [] },
    });
    const out = await run(source, side("rev", [], [], { "/templates/files": list(entry(7, "deck", "deck")), "/templates/files/7": { file: file(0), leftOut: ["Its Theme: x"] } }));
    expect(out.written).toEqual(["POST /templates/files", "POST /templates/files", "POST /workflow-templates/files"]);
    expect(out.text).toContain("changed: deck template Deck");
    expect(out.text).toContain("Not in its file, so not moved: Its Fonts.");
  });

  it("never adds a second Template of another person's name, nor takes pictures away from one", async () => {
    const source = side("rev", [], [], {
      "/templates/files": list(entry(1, "widget", "Theirs"), entry(2, "deck", "Deck"), entry(4, "widget", "Closed")),
      "/templates/files/1": { file: file(1), leftOut: [] },
      "/templates/files/2": { file: file(2), leftOut: [] },
      "/templates/files/4": 404,
    });
    const dest = side("rev", [], [], {
      "/templates/files": list(entry(7, "widget", "Theirs", false), entry(8, "deck", "Deck")),
      "/templates/files/7": { file: file(9), leftOut: [] },
      "/templates/files/8": { file: file(9), leftOut: ["Pictures, drawings and other shapes a template file cannot hold."] },
    });
    const out = await run(source, dest);
    expect(out.written).toEqual([]);
    const answer = JSON.stringify(out.answer);
    expect(answer).toContain("someone else's");
    expect(answer).toContain("writing would take it away");
    expect(answer).toContain("could not be read on the source");
  });
});
