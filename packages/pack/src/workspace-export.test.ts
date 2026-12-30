// The Workspace Export format's checks (GLOSSARY: Workspace Export): a sound file, what it carries, and hostile files.
import { describe, expect, it } from "vitest";
import { checkDashboardTemplateFileValue, DASHBOARD_TEMPLATE_LIMITS } from "./dashboard-template-file.js";
import { checkWorkspaceExport, WORKSPACE_EXPORT_LIMITS, WORKSPACE_EXPORT_SCHEMA, WorkspaceExportChecker } from "./workspace-export.js";

const metricDoc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" };
const themeDoc = { format: "ziffr.theme/1", name: "Calm", colors: { canvas: "#ffffff", surface: "#f5f5f5", ink: "#111111", muted: "#777777", rule: "#dddddd", accent: "#2255ee", good: "#118833", bad: "#cc2222", band: "#e6eeff", data: ["#2255ee"] }, fonts: { heading: "inter", body: "inter", figures: "inter" }, radius: 6, cards: "flat" };
const dashDoc = { format: "ziffr.dashboard-template/1", name: "Sales", slots: [{ label: "Orders" }], widgets: [{ view: "number", slots: [0], x: 0, y: 0, w: 4, h: 3 }] };
const flowDoc = { format: "ziffr.workflow-template/1", name: "Monthly", dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 1 }, { type: "publish", lock: false }] };
const deckDoc = { format: "ziffr.deck-template/1", name: "Review", slots: [{ label: "Orders" }], slides: [{ shapes: [{ shape: "text", x: 10, y: 10, w: 300, text: ["Hello"] }] }] };

const RECORDS: Record<string, unknown>[] = [
  { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Acme", timeZone: "Europe/Berlin", language: "en" } },
  { kind: "group", id: "g1", name: "Sales team" },
  { kind: "theme", id: "t1", theme: themeDoc },
  { kind: "person", id: "p1", name: "Ada Lovelace", email: "ada@example.com", role: "admin", groups: ["g1"] },
  { kind: "metric", id: "m1", key: "orders", metric: metricDoc, tags: ["sales"], owner: "p1", submitters: ["p1"] },
  { kind: "metric", id: "m2", key: "revenue", metric: { ...metricDoc, name: "Revenue" } },
  { kind: "metric", id: "m3", key: "avg", metric: { ...metricDoc, name: "Average", aggregation: "average", formula: "{revenue} / {orders}" } },
  { kind: "dashboard", id: "d1", dashboard: dashDoc, slots: [["m1"]] },
  { kind: "deck", id: "k1", deck: deckDoc, slots: [["m1"]], theme: "t1" },
  { kind: "workflow", id: "w1", workflow: flowDoc, metrics: ["m1", "m2"] },
  { kind: "share", of: { kind: "dashboard", id: "d1" }, with: { kind: "group", id: "g1" } },
  { kind: "target", metric: "m1", period: "2026-01-01", min: 10, max: 20 },
  { kind: "projection", metric: "m1", period: "2027-01-01", value: 12.5 },
  { kind: "value", metric: "m1", period: "2026-01-01", value: 14, recordedAt: "2026-02-01T08:00:00Z", source: "web_form", submittedBy: "Ada Lovelace", breakdown: [{ label: "Germany", value: 9 }, { label: "France", value: 5 }] },
  { kind: "end", counts: { group: 1, theme: 1, person: 1, metric: 3, dashboard: 1, deck: 1, workflow: 1, share: 1, target: 1, projection: 1, value: 1 } },
];
const text = (rs: unknown[]) => rs.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n") + "\n";
const without = (kind: string, rs = RECORDS) => rs.filter((r) => r.kind !== kind);
/** The records with the one at `i` changed. */
const edit = (i: number, f: (r: Record<string, unknown>) => Record<string, unknown>) => RECORDS.map((r, n) => (n === i ? f({ ...r }) : r));
const at = (kind: string, n = 0) => RECORDS.map((r, i) => [r, i] as const).filter(([r]) => r.kind === kind)[n][1];
const problems = (t: string) => {
  const r = checkWorkspaceExport(t);
  return r.ok ? [] : r.problems;
};
const messages = (t: string) => problems(t).map((p) => `${p.line}:${p.path} ${p.message}`);

describe("a Metric with a Calculation Note", () => {
  const with2 = (metric: Record<string, unknown>) => RECORDS.map((r) => (r.kind === "metric" && r.id === "m1" ? { ...r, metric } : r));
  const doc = { ...metricDoc, format: "ziffr.metric/2", calculationNote: "R&D <net> of https://x.example discounts " + "x".repeat(1900) };

  it("travels as ziffr.metric/2, with the app's text rules and up to 2000 characters", () => {
    expect(checkWorkspaceExport(text(with2(doc))).ok).toBe(true);
    expect(checkWorkspaceExport(text(with2({ ...doc, calculationNote: "x".repeat(2001) }))).ok).toBe(false);
    expect(checkWorkspaceExport(text(with2({ ...doc, format: "ziffr.metric/1" }))).ok).toBe(false);
  });
});

describe("a sound Workspace Export", () => {
  it("passes, with its counts", () => {
    const r = checkWorkspaceExport(text(RECORDS));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.records).toBe(RECORDS.length);
      expect(r.counts.value).toBe(1);
      expect(r.header.workspace.name).toBe("Acme");
    }
  });
  it("reads CRLF line ends and a leading byte order mark", () => {
    expect(checkWorkspaceExport("﻿" + text(RECORDS).replace(/\n/g, "\r\n")).ok).toBe(true);
  });
  it("is held to by the published schema: every kind is a branch", () => {
    expect(WORKSPACE_EXPORT_SCHEMA.oneOf).toHaveLength(27);
  });
  it("names the line of each problem", () => {
    const t = text(edit(at("person"), (r) => ({ ...r, email: "not an address" })));
    expect(problems(t)).toEqual([{ path: "email", line: 4, message: "is not allowed here." }].map((p) => expect.objectContaining({ path: p.path, line: p.line })));
  });
});

describe("the order and the references", () => {
  it("knows protection none only, and a digest of sha256 form", () => {
    const head = (extra: object) => text([{ ...RECORDS[0], ...extra }, ...RECORDS.slice(1)]);
    expect(checkWorkspaceExport(head({ protection: "none", digest: `sha256:${"a".repeat(64)}` })).ok).toBe(true);
    expect(messages(head({ protection: "passphrase-1" })).join()).toContain("does not know");
    expect(checkWorkspaceExport(head({ digest: "sha256:abc" })).ok).toBe(false);
  });

  it("needs a header first, and only once", () => {
    expect(messages(text(RECORDS.slice(1)))[0]).toContain("1:kind The first line of a Workspace Export is its header.");
    expect(messages(text([RECORDS[0], RECORDS[0], ...RECORDS.slice(1)]))[0]).toContain("2:kind A second header");
  });
  it("refuses a record that comes before what it names, and one out of order", () => {
    const swapped = [...RECORDS];
    [swapped[at("metric")], swapped[at("person")]] = [swapped[at("person")], swapped[at("metric")]];
    expect(messages(text(swapped)).join("\n")).toContain("comes after records that must follow it");
  });
  it("refuses a dangling reference of every kind", () => {
    for (const [i, field, value] of [
      [at("person"), "groups", ["nope"]],
      [at("metric"), "owner", "nope"],
      [at("metric"), "submitters", ["nope"]],
      [at("dashboard"), "slots", [["nope"]]],
      [at("deck"), "theme", "nope"],
      [at("workflow"), "metrics", ["nope"]],
    ] as const) {
      const out = messages(text(edit(i, (r) => ({ ...r, [field]: value }))));
      expect(out.join("\n"), field).toContain("names “nope”");
    }
    expect(messages(text(edit(at("share"), (r) => ({ ...r, with: { kind: "group", id: "nope" } })))).join()).toContain("names “nope”");
    expect(messages(text(edit(at("value"), (r) => ({ ...r, metric: "nope" })))).join()).toContain("names “nope”");
    expect(messages(text(edit(at("target"), (r) => ({ ...r, metric: "nope" })))).join()).toContain("names “nope”");
  });
  it("refuses a label used twice and an id of another Workspace shaped like a row id (read as a label, not as a row)", () => {
    expect(messages(text([...RECORDS.slice(0, 2), RECORDS[1], ...RECORDS.slice(2)])).join()).toContain("another group");
    expect(problems(text(edit(at("group"), (r) => ({ ...r, id: "../other" })))).length).toBeGreaterThan(0);
    expect(problems(text(edit(at("group"), (r) => ({ ...r, id: "x".repeat(65) })))).length).toBeGreaterThan(0);
  });
  it("refuses two Metrics with one key, two people with one address, and a Share listed twice", () => {
    expect(messages(text(edit(at("metric", 1), (r) => ({ ...r, key: "orders" })))).join()).toContain("key of the Metric on line");
    const dupe = [...RECORDS];
    dupe.splice(at("person") + 1, 0, { ...RECORDS[at("person")], id: "p2", email: "ADA@example.com" });
    expect(messages(text(dupe)).join()).toContain("address of another person");
    const twice = [...RECORDS];
    twice.splice(at("share") + 1, 0, RECORDS[at("share")]);
    expect(messages(text(twice)).join()).toContain("shared with already");
  });
  it("checks a Derived Metric's formula against the Metrics of the file, wherever they are listed", () => {
    expect(messages(text(edit(at("metric", 2), (r) => ({ ...r, metric: { ...(r.metric as object), formula: "{ghost} / {orders}" } })))).join()).toContain("{ghost}");
  });
  it("lets a Derived Metric be counted by a longer period than its inputs, and refuses a shorter one or Aggregation none (spec 0108)", () => {
    const own = (period: string, then?: (r: Record<string, unknown>) => Record<string, unknown>) => messages(text(edit(at("metric", 2), (r) => ({ ...r, metric: { ...(r.metric as object), period } })).map((r) => (then ? then(r) : r)))).join();
    expect(own("quarter")).toBe("");
    expect(own("week")).toContain("cannot be split into shorter periods");
    const noAggregation = (r: Record<string, unknown>) => (r.id === "m2" ? { ...r, metric: { ...(r.metric as object), aggregation: "none" } } : r);
    expect(own("quarter", noAggregation)).toContain("Aggregation none");
  });
  it("reads target() of another Metric, and refuses what is not one Metric between its brackets", () => {
    const with_ = (formula: string) => messages(text(edit(at("metric", 2), (r) => ({ ...r, metric: { ...(r.metric as object), formula } })))).join();
    expect(with_("target({revenue}) - {orders}")).toBe("");
    expect(with_("{orders} / (target( {revenue} ) - 1)")).toBe("");
    expect(with_("target({ghost}) - {orders}")).toContain("{ghost}");
    for (const bad of ["target(1) - {orders}", "target({revenue} - 1)", "prev({orders})"]) expect(with_(bad), bad).toContain("cannot be read");
    expect(with_("{orders} target({revenue})")).toContain("without an operator");
  });
  it("checks that a Slot is filled by as many Metrics as it takes", () => {
    expect(messages(text(edit(at("dashboard"), (r) => ({ ...r, slots: [["m1", "m2"]] })))).join()).toContain("takes one Metric");
    expect(messages(text(edit(at("dashboard"), (r) => ({ ...r, slots: [["m1"], ["m1"]] })))).join()).toContain("has 2 entries");
  });
});

describe("a file that is cut off or padded", () => {
  it("needs its end record, and its counts must be true", () => {
    expect(messages(text(without("end"))).join()).toContain("no end record");
    expect(messages(text(edit(RECORDS.length - 1, (r) => ({ ...r, counts: { ...(r.counts as object), value: 2 } })))).join()).toContain("counts.value says 2 but the file holds 1");
  });
  it("allows nothing after the end", () => {
    expect(messages(text([...RECORDS, RECORDS[1]])).join()).toContain("more after the end record");
  });
  it("refuses an empty file and an empty line", () => {
    expect(problems("")[0].message).toBe("The file is empty.");
    expect(messages(text([RECORDS[0], "", ...RECORDS.slice(1)]))[0]).toContain("2: This line is empty");
  });
});

describe("what is never carried", () => {
  const secrets = ["accessKey", "feedKey", "workspaceKey", "secret", "ciphertext", "webhookUrl", "connector", "slackToken", "telegramChatId", "password", "wrappedKey", "keyId", "apiToken"];
  it.each(secrets)("refuses a field called %s, in words, on any record", (field) => {
    for (const kind of ["header", "person", "metric", "value", "group"]) {
      const i = at(kind);
      const out = messages(text(edit(i, (r) => ({ ...r, [field]: "x" }))));
      expect(out.join(), `${kind} ${field}`).toContain("never carries one");
    }
  });
  it("refuses a Metric's own `key` only where it is not a field, and keeps it where it is", () => {
    expect(checkWorkspaceExport(text(RECORDS)).ok).toBe(true);
    expect(messages(text(edit(at("group"), (r) => ({ ...r, key: "orders" })))).join()).toContain("never carries one");
  });
  it("refuses any other unknown field, nested or not", () => {
    expect(messages(text(edit(at("group"), (r) => ({ ...r, color: "red" })))).join()).toContain("is not a field here");
    expect(messages(text(edit(at("value"), (r) => ({ ...r, note: "x" })))).join()).toContain("is not a field here");
    for (const extra of [{ waitsForApproval: true }, { approvedBy: "x" }]) expect(messages(text(edit(at("value"), (r) => ({ ...r, ...extra })))).join()).toContain("is not a field here");
    expect(problems(text(edit(at("value"), (r) => ({ ...r, forecast: true, note: "x", waitsForApproval: true, approvedBy: "x" }))))).toEqual([]);
    expect(messages(text(edit(at("metric"), (r) => ({ ...r, metric: { ...metricDoc, owner: "x" } })))).join()).toContain("metric.owner is not a field here");
    expect(messages(text(edit(0, (r) => ({ ...r, workspace: { name: "A", logo: "data:x" } })))).join()).toContain("workspace.logo is not a field here");
  });
  it("takes any text a person typed as data, but no control or direction characters, and holds a Pack's items to the Pack's rules", () => {
    for (const name of ["<b>x</b>", "https://evil.example/x", "{{x}}", "R&D @ home 🚀"]) expect(problems(text(edit(at("group"), (r) => ({ ...r, name })))), name).toHaveLength(0);
    for (const bad of ["line\nbreak", "tab\there", "a\u0000b", "a\u202Eb", "a\u2028b", "a\u2067b", "a\u200Fb", "a\u200Bb", "a\u00ADb", "a\uFEFFb", "a\ud800b", "a\u{E0041}b"]) {
      expect(problems(text(edit(at("group"), (r) => ({ ...r, name: bad })))), JSON.stringify(bad)).not.toHaveLength(0);
      expect(problems(text(edit(at("value"), (r) => ({ ...r, submittedBy: bad })))), JSON.stringify(bad)).not.toHaveLength(0);
    }
    // The documents of dashboards, decks, Workflows and Themes take the same text, so none is lost for a title typed in the app.
    const odd = "R&D @ home 🚀 [ ] <b> https://x.example {not a placeholder}";
    const wid = { ...dashDoc.widgets[0], title: odd, settings: { headline: odd, footnote: odd } };
    expect(problems(text(edit(at("dashboard"), (r) => ({ ...r, dashboard: { ...dashDoc, name: odd, slots: [{ label: odd }], widgets: [wid] } }))))).toEqual([]);
    expect(problems(text(edit(at("deck"), (r) => ({ ...r, deck: { ...deckDoc, name: odd, slots: [{ label: odd }], slides: [{ shapes: [{ shape: "text", x: 1, y: 1, w: 100, text: [odd] }] }] } }))))).toEqual([]);
    expect(problems(text(edit(at("workflow"), (r) => ({ ...r, workflow: { ...flowDoc, name: odd, description: odd } }))))).toEqual([]);
    expect(problems(text(edit(at("theme"), (r) => ({ ...r, theme: { ...themeDoc, name: odd } }))))).toEqual([]);
    expect(problems(text(edit(at("dashboard"), (r) => ({ ...r, dashboard: { ...dashDoc, name: "a\u202Eb" } }))))).not.toHaveLength(0);
    expect(problems(text(edit(at("workflow"), (r) => ({ ...r, workflow: { ...flowDoc, name: "a\nb" } }))))).not.toHaveLength(0);
  });
  it("takes a View Design inside a widget with the same loose text, in a dashboard and in a deck, and a Pack still does not", () => {
    const odd = "R&D @ home 🚀 https://x.example";
    const design = { format: "ziffr.view/1", name: odd, description: odd, kind: "metric", slots: [{ label: odd, metrics: "one" }], size: { w: 6, h: 6 }, empty: odd, parts: [{ mark: "text", content: [odd, { show: "latest.value", before: odd, after: "@" }] }] };
    const widget = { view: "design", slots: [0], x: 0, y: 0, w: 6, h: 6, settings: { design } };
    expect(problems(text(edit(at("dashboard"), (r) => ({ ...r, dashboard: { ...dashDoc, widgets: [widget] } }))))).toEqual([]);
    expect(problems(text(edit(at("deck"), (r) => ({ ...r, deck: { ...deckDoc, slides: [{ shapes: [{ shape: "widget", view: "design", slots: [0], x: 10, y: 10, w: 400, h: 300, settings: widget.settings }] }] } }))))).toEqual([]);
    // The reasons not to carry markup or control characters hold in a design too.
    const bad = { ...widget, settings: { design: { ...design, name: "a\u202Eb" } } };
    expect(problems(text(edit(at("dashboard"), (r) => ({ ...r, dashboard: { ...dashDoc, widgets: [bad] } }))))).not.toHaveLength(0);
    expect(checkDashboardTemplateFileValue({ ...dashDoc, widgets: [widget] }).ok).toBe(false);
  });
  it("refuses a Theme that brings a logo, and a dashboard that names an item of a Pack", () => {
    expect(messages(text(edit(at("theme"), (r) => ({ ...r, theme: { ...themeDoc, slides: { logo: "pack" } } })))).join()).toContain("theme.slides.logo");
    expect(messages(text(edit(at("dashboard"), (r) => ({ ...r, dashboard: { ...dashDoc, slots: [{ label: "Orders", suggests: "orders" }] } })))).join()).toContain("only a Starter Kit holding it can give");
  });
});

describe("hostile files", () => {
  it("refuses a line over the limit, before it is walked", () => {
    const big = JSON.stringify({ kind: "group", id: "g1", name: "x".repeat(WORKSPACE_EXPORT_LIMITS.lineBytes) });
    expect(messages(text([RECORDS[0], big]))[0]).toContain("bytes; at most");
  });
  it("refuses deep nesting", () => {
    const deep = '{"kind":"group","id":"g1","name":' + "[".repeat(40) + "]".repeat(40) + "}";
    expect(messages(text([RECORDS[0], deep]))[0]).toContain("nested more than");
  });
  it("reads __proto__, constructor and prototype as data, never as a prototype", () => {
    const pollute = '{"kind":"group","id":"g1","name":"A","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}';
    const out = messages(text([RECORDS[0], pollute]));
    expect(out.join()).toContain("__proto__");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // As a label or a key it is refused by pattern, and held in Maps so it could not pollute anyway.
    expect(problems(text(edit(at("group"), (r) => ({ ...r, id: "__proto__" }))))).not.toHaveLength(0);
    expect(problems(text(edit(at("metric"), (r) => ({ ...r, key: "__proto__" }))))).not.toHaveLength(0);
    const twice = '{"kind":"group","id":"g1","id":"g2","name":"A"}';
    expect(messages(text([RECORDS[0], twice]))[0]).toContain("given twice");
  });
  it("refuses huge, infinite and over-precise numbers, and numbers that are not numbers", () => {
    const v = (value: unknown) => text(edit(at("value"), (r) => ({ ...r, value })));
    expect(problems(v(1e16))).not.toHaveLength(0);
    expect(problems(v(-1e300))).not.toHaveLength(0);
    expect(problems(text(RECORDS.map((r) => JSON.stringify(r)).map((l) => (l.includes('"value":14') ? l.replace('"value":14', '"value":1e999') : l))))).not.toHaveLength(0);
    expect(problems(text(RECORDS.map((r) => JSON.stringify(r)).map((l) => (l.includes('"value":14') ? l.replace('"value":14', '"value":9' + "9".repeat(80)) : l))))).not.toHaveLength(0);
    expect(messages(v(0.123456789)).join()).toContain("more than 8 decimals");
    expect(problems(v("14"))).not.toHaveLength(0);
    expect(problems(v(null))).not.toHaveLength(0);
    expect(problems(text(RECORDS.map((r) => JSON.stringify(r)).map((l) => (l.includes('"value":14') ? l.replace('"value":14', '"value":NaN') : l))))).not.toHaveLength(0);
    expect(problems(v(14.25))).toHaveLength(0);
  });
  it("refuses invalid and out-of-range dates and moments", () => {
    const p = (period: string) => text(edit(at("value"), (r) => ({ ...r, period })));
    for (const bad of ["2026-02-30-", "2026-13-01", "2026-00-10", "0000-01-01", "1800-01-01", "2300-01-01", "2026-1-1", "20260101", "2026-01-01T00:00:00Z", ""]) expect(problems(p(bad)), bad).not.toHaveLength(0);
    expect(messages(p("2026-02-30")).join()).toContain("not a real day");
    expect(messages(p("2026-01-15")).join()).toContain("does not start a month");
    const t = (recordedAt: string) => text(edit(at("value"), (r) => ({ ...r, recordedAt })));
    for (const bad of ["2026-02-30T00:00:00Z", "2026-01-01T25:00:00Z", "2026-01-01T00:61:00Z", "2026-01-01 00:00:00Z", "2026-01-01T00:00:00+02:00", "yesterday"]) expect(problems(t(bad)), bad).not.toHaveLength(0);
    expect(problems(text(edit(0, (r) => ({ ...r, exportedAt: "2026-02-31T00:00:00Z" }))))).not.toHaveLength(0);
    expect(problems(text(edit(0, (r) => ({ ...r, workspace: { name: "A", timeZone: "Mars/Olympus" } }))))).not.toHaveLength(0);
  });
  it("refuses a Target Range that is backwards or empty, and a Breakdown label twice", () => {
    expect(messages(text(edit(at("target"), (r) => ({ ...r, min: 30 })))).join()).toContain("above max");
    expect(messages(text(edit(at("target"), (r) => ({ kind: "target", metric: r.metric, period: r.period })))).join()).toContain("needs “min”");
    expect(messages(text(edit(at("value"), (r) => ({ ...r, breakdown: [{ label: "A", value: 1 }, { label: "A", value: 2 }] })))).join()).toContain("names a label twice");
  });
  it("accepts a Breakdown with parents and refuses what the app would refuse (spec 0041, ticket 12)", () => {
    const withRows = (breakdown: unknown[]) => text(edit(at("value"), (r) => ({ ...r, breakdown })));
    const chain = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `L${i}`, value: 1, ...(i ? { parent: `L${i - 1}` } : {}) }));
    expect(problems(withRows([{ label: "DE", value: 9 }, { label: "Berlin", value: 5, parent: "de" }, { label: "AT", value: 1 }]))).toHaveLength(0);
    expect(problems(withRows(chain(4)))).toHaveLength(0);
    expect(messages(withRows(chain(5))).join()).toContain("5 levels down");
    expect(messages(withRows([{ label: "A", value: 1, parent: "B" }, { label: "B", value: 1, parent: "A" }])).join()).toContain("among its own parents");
    expect(messages(withRows([{ label: "A", value: 1, parent: "Z" }, { label: "B", value: 1 }])).join()).toContain("no row of the breakdown has that name");
    expect(messages(withRows([{ label: "A", value: 1 }, { label: "a", value: 1, parent: "A" }])).join()).toContain("two rows");
    expect(problems(withRows([{ label: "A", value: 1, parent: 3 }, { label: "B", value: 1 }]))).not.toHaveLength(0);
    // 200 rows are the file's own limit already; a parent adds no way past it.
    const many = Array.from({ length: 200 }, (_, i) => ({ label: `R${i}`, value: 1, ...(i ? { parent: "R0" } : {}) }));
    expect(problems(withRows(many))).toHaveLength(0);
    expect(problems(withRows([...many, { label: "R200", value: 1, parent: "R0" }]))).not.toHaveLength(0);
  });
  it("refuses a newer format by name, an unknown record and a wrong kind", () => {
    expect(messages(text(edit(0, (r) => ({ ...r, format: "ziffr.workspace-export/99" }))))[0]).toContain("This file is in format ziffr.workspace-export/99; this Ziffr reads ziffr.workspace-export/1, ziffr.workspace-export/2");
    expect(messages(text(edit(at("group"), (r) => ({ ...r, kind: "gizmo" }))))[0]).toContain("is not a record this Ziffr reads");
    expect(messages(text([RECORDS[0], "[]"]))[0]).toContain("must be an object");
    expect(messages(text([RECORDS[0], '{"id":"x"}']))[0]).toContain("needs the field “kind”");
    expect(messages(text([RECORDS[0], "not json"]))[0]).toContain("2:");
  });
  it("refuses more records of a kind than a Workspace can have, and says so once per record", () => {
    const c = new WorkspaceExportChecker();
    c.line(JSON.stringify(RECORDS[0]));
    let last: ReturnType<typeof c.line> | undefined;
    for (let i = 0; i <= WORKSPACE_EXPORT_LIMITS.perKind.group; i++) last = c.line(JSON.stringify({ kind: "group", id: `g${i}`, name: `Group ${i}` }));
    expect(last && !last.ok && last.problems[0].message).toContain("more than 1,000");
  });
  it("keeps the problems of a file with many mistakes to the first 50", () => {
    const many = [RECORDS[0], ...Array.from({ length: 200 }, (_, i) => ({ kind: "group", id: `g${i}`, name: "x", color: "red" }))];
    expect(problems(text(many))).toHaveLength(50);
  });
  it("holds a lot of values with a bounded memory: only labels are kept", () => {
    const c = new WorkspaceExportChecker();
    for (const r of RECORDS.slice(0, at("value"))) expect(c.line(JSON.stringify(r)).ok).toBe(true);
    for (let i = 0; i < 20_000; i++) expect(c.line(JSON.stringify({ kind: "value", metric: "m1", period: "2026-01-01", value: i })).ok).toBe(true);
    expect(c.recordCounts.value).toBe(20_000);
  });
  it("does not stall on a long text that almost matches the address pattern", () => {
    const started = Date.now();
    problems(text(edit(at("person"), (r) => ({ ...r, email: "a@" + "a.".repeat(120) + "b", name: "x ".repeat(55) }))));
    expect(Date.now() - started).toBeLessThan(1000);
  });
  it("counts periods from the Workspace's year start, and weeks from Monday", () => {
    const withYear = (yearStart: number, period: string, metricPeriod: string) => {
      const rs = edit(0, (r) => ({ ...r, workspace: { name: "A", yearStart } }));
      rs[at("metric")] = { ...RECORDS[at("metric")], metric: { ...metricDoc, period: metricPeriod } };
      rs[at("value")] = { ...RECORDS[at("value")], period };
      return problems(text(rs.filter((r) => r.kind !== "target" && r.kind !== "projection").map((r) => (r.kind === "end" ? { ...r, counts: { ...(r.counts as object), target: 0, projection: 0 } } : r)))).filter((p) => p.path === "period");
    };
    expect(withYear(2, "2026-02-01", "quarter")).toHaveLength(0);
    expect(withYear(2, "2026-05-01", "quarter")).toHaveLength(0);
    expect(withYear(2, "2026-04-01", "quarter")).toHaveLength(1);
    expect(withYear(2, "2026-02-01", "year")).toHaveLength(0);
    expect(withYear(1, "2026-02-01", "year")).toHaveLength(1);
    expect(withYear(1, "2026-01-07", "week")).toHaveLength(1);
    expect(withYear(1, "2026-01-05", "week")).toHaveLength(0);
    expect(problems(text(edit(0, (r) => ({ ...r, workspace: { name: "A", yearStart: 13 } }))))).not.toHaveLength(0);
  });
  it("lists targets and projections once each, in rising order", () => {
    const dup = [...RECORDS];
    dup.splice(at("target") + 1, 0, RECORDS[at("target")]);
    expect(messages(text(dup)).join()).toContain("comes at or before the target");
    const back = [...RECORDS];
    back.splice(at("projection") + 1, 0, { ...RECORDS[at("projection")], period: "2026-06-01" });
    expect(messages(text(back)).join()).toContain("comes at or before the projection");
  });
  it("checks 10,000 formulas in a moment", () => {
    const rs: Record<string, unknown>[] = [RECORDS[0]];
    for (let i = 0; i < 10_000; i++) rs.push({ kind: "metric", id: `m${i}`, key: `k${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (Math.floor(i / 26) % 26))}${String.fromCharCode(97 + (Math.floor(i / 676) % 26))}`, metric: { ...metricDoc, formula: "{ghost} + 1" } });
    rs.push({ kind: "end", counts: { ...(RECORDS.at(-1)!.counts as object), group: 0, theme: 0, person: 0, metric: 10_000, dashboard: 0, deck: 0, workflow: 0, share: 0, target: 0, projection: 0, value: 0 } });
    const started = Date.now();
    expect(problems(text(rs)).length).toBeGreaterThan(0);
    // Generous for a busy test machine; a check that grows faster than the file would take many times longer.
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe("the Font Sets a team picked", () => {
  const withFonts = (key: unknown, kinds = ["header", "dashboard", "deck"]) =>
    text(RECORDS.map((r) => (!kinds.includes(r.kind as string) ? r : r.kind === "header" ? { ...r, workspace: { ...(r.workspace as object), fontSet: key } } : { ...r, fontSet: key })));

  it("travel on the team's settings, a dashboard and a deck, by key", () => {
    expect(checkWorkspaceExport(withFonts("editorial")).ok).toBe(true);
  });
  it("may name a set this Ziffr does not list: the import leaves it out", () => {
    expect(checkWorkspaceExport(withFonts("a-later-set")).ok).toBe(true);
  });
  it("are refused unless shaped like a key, and on any other record", () => {
    for (const bad of ["", "Inter", "inter; x", "https://x.example/f.css", "x".repeat(41), 7, null, ["inter"]])
      for (const kind of ["header", "dashboard", "deck"]) expect(checkWorkspaceExport(withFonts(bad, [kind])).ok, `${kind} ${JSON.stringify(bad)}`).toBe(false);
    expect(checkWorkspaceExport(withFonts("inter", ["metric"])).ok).toBe(false);
  });
});

describe("a Total", () => {
  const sum = { kind: "metric", id: "m4", key: "all-orders", metric: { ...metricDoc, name: "All orders" } };
  const second = { kind: "metric", id: "m5", key: "orders-north", metric: { ...metricDoc, name: "Orders North" } };
  const total = { kind: "total", metric: "m4", targets: "own", open: true, parts: [{ metric: "m1", first: "2026-01-01" }, { metric: "m5", first: "2026-01-01", last: "2026-03-01" }] };
  // The file with the two Metrics and a `total` record after the Metrics, written as the version that knows it.
  const file = (t: Record<string, unknown> = total, format = "ziffr.workspace-export/2", more: Record<string, unknown>[] = []) => {
    const rs = [...RECORDS];
    rs.splice(at("dashboard"), 0, sum, second, ...more, t);
    return text(rs.map((r) => (r.kind === "header" ? { ...r, format } : r.kind === "end" ? { kind: "end", counts: { ...(r.counts as object), metric: 5 + more.length, total: 1 } } : r)));
  };

  it("travels with its list, in a file of version 2", () => {
    const r = checkWorkspaceExport(file());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.counts.total).toBe(1);
  });
  it("is refused in a file of version 1, by name", () => {
    expect(messages(file(total, "ziffr.workspace-export/1")).join()).toContain("is ziffr.workspace-export/2 or later, and its header says so");
  });
  it("adds up only Metrics of the file that take values and go with it", () => {
    const part = (metric: string, over: Record<string, unknown> = {}) => ({ ...total, parts: [{ metric, first: "2026-01-01", ...over }] });
    const said = (t: Record<string, unknown>, more: Record<string, unknown>[] = []) => messages(file(t, "ziffr.workspace-export/2", more)).join();
    expect(said(part("m9"))).toContain("no metric listed before");
    expect(said(part("m3"))).toContain("takes values");
    expect(said(part("m4"))).toContain("takes values");
    expect(said(part("m2", {}), [])).toBe("");
    expect(said(part("m6"), [{ kind: "metric", id: "m6", key: "weekly", metric: { ...metricDoc, name: "Weekly", period: "week" } }])).toContain("does not go with the Total");
    expect(said(part("m1", { last: "2025-12-01" }))).toContain("before the first period");
    expect(said(part("m1", { first: "2026-01-15" }))).toContain("does not start a month");
    expect(said({ ...total, parts: [total.parts[0], total.parts[0]] })).toContain("twice");
    expect(said({ ...total, metric: "m3", parts: [] })).toContain("has a formula");
    expect(said({ ...total, metric: "m9", parts: [{ metric: "m1", first: "2026-01-01" }] })).toContain("no metric listed before");
  });
  it("is made one once", () => {
    const rs = file().trimEnd().split("\n");
    const i = rs.findIndex((l) => l.includes('"kind":"total"'));
    rs.splice(i, 0, rs[i]);
    expect(messages(rs.join("\n") + "\n").join()).toContain("is a Total already");
  });
});

describe("an Offer", () => {
  const made = { kind: "offer", direction: "made", metric: "m1", name: "Orders", workspace: "Sales", state: "live", madeAt: "2026-12-01T09:00:00Z", beyondMembers: false };
  const received = { kind: "offer", direction: "received", name: "Pipeline", workspace: "Marketing", state: "live", madeAt: "2026-12-02T09:00:00Z" };
  // The file with Offer records after the Shares, in the version that knows them.
  const file = (offers: Record<string, unknown>[], format = "ziffr.workspace-export/3") => {
    const rs = [...RECORDS];
    rs.splice(at("target"), 0, ...offers);
    return text(rs.map((r) => (r.kind === "header" ? { ...r, format } : r.kind === "end" ? { kind: "end", counts: { ...(r.counts as object), offer: offers.length } } : r)));
  };
  it("travels in a file of version 3, made and received", () => {
    const r = checkWorkspaceExport(file([made, received]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.counts.offer).toBe(2);
  });
  it("is refused in an older file, by name", () => {
    expect(messages(file([made], "ziffr.workspace-export/2")).join()).toContain("is ziffr.workspace-export/3, and its header says so");
  });
  it("names a Metric of the file when made, and none when received", () => {
    expect(problems(file([{ ...made, metric: "m9" }])).length).toBeGreaterThan(0);
    expect(problems(file([{ ...made, metric: undefined }])).length).toBeGreaterThan(0);
    expect(problems(file([{ ...received, metric: "m1" }])).length).toBeGreaterThan(0);
  });
  it("holds no value and no field the schema does not list", () => {
    expect(problems(file([{ ...made, value: 14 }])).length).toBeGreaterThan(0);
    expect(problems(file([{ ...received, series: [] }])).length).toBeGreaterThan(0);
  });
  it("has an end time exactly when it ended", () => {
    expect(problems(file([{ ...made, state: "ended" }])).length).toBeGreaterThan(0);
    expect(problems(file([{ ...made, endedAt: "2026-12-03T09:00:00Z" }])).length).toBeGreaterThan(0);
    expect(checkWorkspaceExport(file([{ ...made, state: "ended", endedAt: "2026-12-03T09:00:00Z" }])).ok).toBe(true);
  });
});

describe("version 4: what lives inside the Workspace", () => {
  const v4 = (extra: Record<string, unknown>[], counts: Record<string, number> = {}) => {
    const rs = RECORDS.filter((r) => r.kind !== "end").map((r) => (r.kind === "header" ? { ...r, format: "ziffr.workspace-export/4" } : r));
    const end = { kind: "end", counts: { group: 1, theme: 1, person: 1, metric: 3, dashboard: 1, deck: 1, workflow: 1, share: 1, target: 1, projection: 1, value: 1, ...counts } };
    // The new kinds come after the values (step 7), then the end.
    return [...rs, ...extra, end];
  };
  const NOTE = { kind: "note", metric: "m1", period: "2026-01-01", text: "Includes the late order", by: "Ada Lovelace", at: "2026-02-02T08:00:00Z" };
  const LOCK = { kind: "lock", metric: "m1", period: "2026-01-01" };

  it("accepts the new kinds in a version 4 file, counted only where present", () => {
    expect(messages(text(v4([NOTE, LOCK], { note: 1, lock: 1 })))).toEqual([]);
    expect(messages(text(v4([])))).toEqual([]);
  });

  it("refuses a new kind in a file that says it is an older version", () => {
    const PROBE = { note: NOTE, lock: LOCK, alert: { kind: "alert", metric: "m1", person: "p1", condition: "at_or_above", level: "50", delivery: "usual", includeUnapproved: true, paused: true }, contact: { kind: "contact", id: "c1", name: "Ada", email: "ada@example.test", submits: ["m1"] } };
    for (const [kind, rec] of Object.entries(PROBE)) {
      const rs = v4([rec], { [kind]: 1 }).map((r) => (r.kind === "header" ? { ...r, format: "ziffr.workspace-export/3" } : r));
      const out = messages(text(rs));
      expect(out.length, kind).toBeGreaterThan(0);
      expect(out.join("\n"), kind).toMatch(/version 4|workspace-export\/4/);
    }
  });

  it("refuses a note about a Metric the file does not hold, and a secret-looking field", () => {
    expect(messages(text(v4([{ ...NOTE, metric: "m9" }], { note: 1 }))).length).toBeGreaterThan(0);
    expect(messages(text(v4([{ ...NOTE, token: "x" }], { note: 1 }))).length).toBeGreaterThan(0);
  });

  it("refuses a count that does not match, and a stand-in who stands in for themselves", () => {
    expect(messages(text(v4([NOTE], { note: 2 }))).length).toBeGreaterThan(0);
    expect(messages(text(v4([{ kind: "standin", metric: "m1", submitter: "p1", standIn: "p1" }], { standin: 1 }))).length).toBeGreaterThan(0);
  });

  it("reads versions 1 to 3 as before", () => {
    expect(messages(text(RECORDS))).toEqual([]);
  });
});

describe("a Metric that is hidden from lists (spec 0119)", () => {
  const i = at("metric", 1);
  it("takes `hidden` as true or false, and a file without it is sound", () => {
    expect(problems(text(edit(i, (r) => ({ ...r, hidden: true }))))).toEqual([]);
    expect(problems(text(edit(i, (r) => ({ ...r, hidden: false }))))).toEqual([]);
    expect(problems(text(RECORDS))).toEqual([]);
  });
  it("refuses anything but a boolean, since the file is untrusted", () => {
    for (const bad of ["true", 1, null, {}]) expect(problems(text(edit(i, (r) => ({ ...r, hidden: bad })))).length).toBeGreaterThan(0);
    });
  });

describe("a file with more than versions 1 to 4 held (version 5)", () => {
  const withFormat = (format: string, rs: Record<string, unknown>[]) => text(rs.map((r) => (r.kind === "header" ? { ...r, format } : r)));
  const manyTags = RECORDS.map((r) => (r.kind === "metric" && r.id === "m1" ? { ...r, tags: Array.from({ length: 13 }, (_, i) => `tag${i}`) } : r));
  const slotsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Slot ${i}` }));
  const bigDash = RECORDS.map((r) => (r.kind === "dashboard" ? { ...r, dashboard: { ...dashDoc, slots: slotsOf(13) }, slots: Array.from({ length: 13 }, () => ["m1"]) } : r));
  const manyWidgets = RECORDS.map((r) => (r.kind === "dashboard" ? { ...r, dashboard: { ...dashDoc, widgets: Array.from({ length: 41 }, (_, i) => ({ view: "number", slots: [0], x: 0, y: i * 3, w: 4, h: 3 })) } } : r));

  it("reads 13 Tags, 13 Slots and 41 widgets in version 5", () => {
    for (const rs of [manyTags, bigDash, manyWidgets]) expect(messages(withFormat("ziffr.workspace-export/5", rs))).toEqual([]);
  });
  it("refuses them in an older version, naming version 5", () => {
    expect(messages(withFormat("ziffr.workspace-export/4", manyTags)).join()).toContain("a Metric with more than 12 Tags is ziffr.workspace-export/5");
    expect(messages(withFormat("ziffr.workspace-export/1", bigDash)).join()).toContain("a dashboard with more than 12 Slots is ziffr.workspace-export/5");
    expect(messages(withFormat("ziffr.workspace-export/3", manyWidgets)).join()).toContain("a dashboard with more than 40 widgets is ziffr.workspace-export/5");
  });
  it("holds the safety size still: more Tags than the file's own limit are refused", () => {
    const tooMany = RECORDS.map((r) => (r.kind === "metric" && r.id === "m1" ? { ...r, tags: Array.from({ length: WORKSPACE_EXPORT_LIMITS.tags + 1 }, (_, i) => `tag${i}`) } : r));
    expect(messages(withFormat("ziffr.workspace-export/5", tooMany)).length).toBeGreaterThan(0);
  });
});

describe("a dashboard with 30 Slots (the 'Sales forecast' case)", () => {
  const slotsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Slot ${i}` }));
  const forecast = { ...dashDoc, name: "Sales forecast", slots: slotsOf(30), widgets: Array.from({ length: 60 }, (_, i) => ({ view: "number", slots: [29 - (i % 30)], x: 0, y: i * 3, w: 4, h: 3 })) };
  const rs = RECORDS.map((r) => (r.kind === "dashboard" ? { ...r, dashboard: forecast, slots: Array.from({ length: 30 }, () => ["m1"]) } : r));
  it("is read by the Workspace Export", () => {
    expect(messages(text(rs.map((r) => (r.kind === "header" ? { ...r, format: "ziffr.workspace-export/5" } : r))))).toEqual([]);
  });
  it("is still refused by the Dashboard Template reader, whose limits stay 12 Slots and 40 widgets", () => {
    expect(DASHBOARD_TEMPLATE_LIMITS).toMatchObject({ slots: 12, widgets: 40 });
    expect(checkDashboardTemplateFileValue(forecast).ok).toBe(false);
    expect(checkDashboardTemplateFileValue({ ...forecast, slots: slotsOf(12), widgets: forecast.widgets.slice(0, 40).map((w) => ({ ...w, slots: [0] })) }).ok).toBe(true);
  });
});


describe("what figures of a Snapshot rested on", () => {
  const snapshot = (rests: unknown, at: number[]) => ({ kind: "snapshot", dashboard: "d1", label: "May", start: "2026-05-01", end: "2026-05-31", takenAt: "2026-06-01T00:00:00Z", shown: true, rests, figures: [{ metric: "m1", period: "2026-05-01", value: 1, rests: at }] });
  const file = (r: object) => text([{ ...RECORDS[0], format: "ziffr.workspace-export/10" }, ...RECORDS.slice(1, -1), r, { kind: "end", counts: { ...(RECORDS.at(-1) as { counts: object }).counts, snapshot: 1 } }]);
  const entry = { total: "m2", parts: ["m1"] };

  it("names no position and no Metric twice, and no more positions than a formula reads Totals", () => {
    expect(messages(file(snapshot([entry], [0])))).toEqual([]);
    expect(messages(file(snapshot([entry], [0, 0]))).join()).toContain("figures[0].rests names a position twice");
    expect(messages(file(snapshot([{ total: "m2", parts: ["m1", "m1"] }], [0]))).join()).toContain("rests[0].parts names a Metric twice");
    const many = Array.from({ length: WORKSPACE_EXPORT_LIMITS.restsPerFigure + 1 }, (_, i) => i);
    expect(checkWorkspaceExport(file(snapshot(many.map(() => entry), many))).ok).toBe(false);
  });
});
