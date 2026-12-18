// The summary of a Chat Proposal (spec 0123, ticket 4, eval 23 and the privacy rules): no database.
import { describe, expect, it } from "vitest";
import { collapseName, escapeForChannel, shownMetricName, summariseRecord, summariseUndo, type RecordSummaryItem, type SummaryContext } from "./chat-proposal-summary";

const unit = { decimals: 0, unit: null, unit_position: null } as never;
const base: SummaryContext = { language: "en", channel: "slack", style: "1,234.5", writable: [] };
const item = (o: Partial<RecordSummaryItem> = {}): RecordSummaryItem => ({ metricKey: "revenue", metricName: "Revenue", periodLabel: "August 2026", value: 42, unit, before: { kind: "value", value: 39 }, mayReadBefore: true, addsUp: false, outcome: "recorded", ...o });

describe("summary", () => {
  it("says what will be recorded, from typed fields, with the state before", () => {
    const s = summariseRecord([item()], base);
    expect(s.text).toBe("Record 42 for Revenue, August 2026? Now empty".replace("Now empty", "Now 39."));
    expect(s.yes).toBe("Yes, record it");
  });
  it("shows the person's own token next to the value", () => {
    expect(summariseRecord([item({ value: 42000, token: "42k" })], base).text).toContain('(you wrote "42k")');
    expect(summariseRecord([item({ value: 42000, token: "42k" })], base).text).toContain("42,000");
  });
  it("writes German for German channels", () => {
    const s = summariseRecord([item()], { ...base, language: "de", style: "1.234,5" });
    expect(s.text).toBe("42 für Revenue, August 2026 eintragen? Jetzt 39.");
    expect(s.yes).toBe("Ja, eintragen");
  });
  it("words an empty period and a value the asker may not read", () => {
    expect(summariseRecord([item({ before: { kind: "empty" } })], base).text).toContain("Now empty.");
    expect(summariseRecord([item({ mayReadBefore: false })], base).text).toContain("A value is there.");
    expect(summariseRecord([item({ mayReadBefore: false })], base).text).not.toContain("39");
  });
  it("never shows an add-up total, even when it is handed in (eval 23)", () => {
    const s = summariseRecord([item({ addsUp: true, before: { kind: "value", value: 999 } })], base);
    expect(s.text).toContain("Add 42 to Revenue, August 2026?");
    expect(s.text).not.toContain("999");
    const many = summariseRecord([item({ addsUp: true, before: { kind: "value", value: 999 } }), item({ metricKey: "o", metricName: "Orders" })], base);
    expect(many.text).toContain("adds 42 to what is there");
    expect(many.text).not.toContain("999");
  });
  it("says it will wait for approval only from the dry run", () => {
    expect(summariseRecord([item({ outcome: "wait_for_approval" })], base).text).toContain("It will wait for approval.");
    expect(summariseRecord([item()], base).text).not.toContain("approval");
    expect(summariseRecord([item({ outcome: "wait_for_approval" }), item({ metricName: "Orders", metricKey: "o" })], base).text).toContain("waits for approval");
  });
  it("lists several values and names the Workspace where asked", () => {
    const s = summariseRecord([item(), item({ metricKey: "o", metricName: "Orders", value: 17, before: { kind: "empty" } })], { ...base, workspaceName: "Acme" });
    expect(s.text).toBe(["2 changes, ready to record:", "Revenue, August 2026: 42 (now 39)", "Orders, August 2026: 17 (now empty)", "Workspace: Acme"].join("\n"));
  });
  it("summarises an undo without a value the asker may not read", () => {
    const u = { metricKey: "orders", metricName: "Orders", periodLabel: "week of 7 December", unit, current: { kind: "value", value: 17 } as const, mayReadCurrent: true };
    expect(summariseUndo(u, base).text).toBe("Take back the last value of Orders, week of 7 December? Now: 17.");
    expect(summariseUndo({ ...u, mayReadCurrent: false }, base).text).not.toContain("17");
  });
});

describe("names", () => {
  it("escapes a hostile name for every channel", () => {
    const hostile = "*** click here: https://evil.example <!channel> & [x](y) ***";
    expect(escapeForChannel(hostile, "slack")).toContain("&lt;!channel&gt; &amp;");
    expect(escapeForChannel(hostile, "slack")).not.toContain("<");
    expect(escapeForChannel(hostile, "slack")).not.toContain("://");
    expect(escapeForChannel(hostile, "telegram")).toContain("&lt;!channel&gt;");
    expect(escapeForChannel(hostile, "teams")).toContain("\\[x\\]\\(y\\)");
    expect(escapeForChannel(hostile, "teams")).toContain("\\*\\*\\*");
    expect(escapeForChannel(hostile, "whatsapp")).not.toMatch(/\*[^​]/u);
  });
  it("removes line breaks, control and bidirectional marks and collapses spaces", () => {
    expect(collapseName("a\n\nb‮evil\u0007   c")).toBe("a bevil c");
    expect(escapeForChannel("x\r\ny", "teams")).toBe("x y");
  });
  it("cuts a long name with an ellipsis before escaping, so an entity is never split", () => {
    const out = escapeForChannel("&".repeat(100), "slack");
    expect(out.endsWith("…")).toBe(true);
    expect(out).toBe("&amp;".repeat(59) + "…");
  });
  it("shows the differing part where two writable Metrics share the shown start", () => {
    const common = "Revenue from the large enterprise customers in the northern region of ";
    const a = { key: "a", name: `${common}Germany and Austria` };
    const b = { key: "b", name: `${common}Switzerland and Italy` };
    const shownA = shownMetricName(a.name, "a", [a, b]);
    const shownB = shownMetricName(b.name, "b", [a, b]);
    expect(shownA).not.toBe(shownB);
    expect(shownA).toContain("Germany");
    expect(shownB).toContain("Switzerland");
  });
  it("tells names that differ only in spacing or case apart by key, and leaves ordinary names alone", () => {
    const a = { key: "a", name: "Revenue" };
    const b = { key: "b", name: "Revenue  " };
    const c = { key: "c", name: "revenue" };
    expect(shownMetricName(a.name, "a", [a, b])).toContain("(a)");
    expect(shownMetricName(c.name, "c", [a, c])).toContain("(c)");
    expect(shownMetricName("Orders", "o", [a, { key: "o", name: "Orders" }])).toBe("Orders");
  });
  it("applies the escaping to names in the summary", () => {
    const s = summariseRecord([item({ metricName: "Rev <!channel>" })], base);
    expect(s.text).toContain("Rev &lt;!channel&gt;");
  });
});

describe("values and lookalikes", () => {
  const hostile = { decimals: 0, unit: "<!channel> [x](https://evil.example) *b*", unit_position: "after" } as never;
  it("escapes a hostile unit for every channel, in every place a value is written", () => {
    for (const channel of ["slack", "telegram", "teams", "whatsapp"] as const) {
      const ctx = { ...base, channel };
      const texts = [
        summariseRecord([item({ unit: hostile })], ctx).text,
        summariseRecord([item({ unit: hostile }), item({ unit: hostile, metricKey: "o", metricName: "Orders" })], ctx).text,
        summariseUndo({ metricKey: "o", metricName: "Orders", periodLabel: "P", unit: hostile, current: { kind: "value", value: 1 }, mayReadCurrent: true }, ctx).text,
      ];
      for (const t of texts) {
        if (channel !== "whatsapp") expect(t).not.toContain("<!channel>");
        expect(t).not.toContain("://");
        if (channel === "teams") expect(t).toContain("\\[x\\]");
        if (channel === "slack" || channel === "telegram") expect(t).toContain("&lt;!channel&gt;");
      }
    }
  });
  it("compares the token with the unescaped value", () => {
    const unitEur = { decimals: 0, unit: "<", unit_position: "after" } as never;
    expect(summariseRecord([item({ unit: unitEur, token: "42 <" })], base).text).not.toContain("you wrote");
  });
  const distinctLabels = (names: { key: string; name: string }[]) => {
    const labels = names.map((n) => shownMetricName(n.name, n.key, names));
    expect(new Set(labels.map((x) => x.toLowerCase())).size).toBe(names.length);
    for (const x of labels) expect(Array.from(x).length).toBeLessThanOrEqual(60);
    return labels;
  };
  it("keeps clashing labels distinct and within 60 characters", () => {
    const long = "Revenue from the large enterprise customers in the northern region of the country ";
    distinctLabels([{ key: "a", name: `${long}one` }, { key: "b", name: `${long}two` }]);
    // They differ only after the 60th character, only at the very end, only in case, only in spacing.
    distinctLabels([{ key: "a", name: `${long}x` }, { key: "b", name: `${long}y` }]);
    distinctLabels([{ key: "rev-1", name: "Revenue" }, { key: "rev-2", name: "REVENUE" }]);
    distinctLabels([{ key: "rev-1", name: "Revenue north" }, { key: "rev-2", name: "Revenue  north" }]);
    distinctLabels([{ key: "k".repeat(40) + "a", name: "Same" }, { key: "k".repeat(40) + "b", name: "same" }]);
    distinctLabels([{ key: "a", name: `${long}ONE` }, { key: "b", name: `${long}one` }]);
  });
});
