import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Roundup } from "./roundup";
import { cut, roundupBlocks, safe } from "./slack-roundup-blocks";

const m = (name: string) => ({ name, slug: "x", path: "/metrics/x" });
const EVIL = "<!channel> *x* <https://evil|click>";
const base = (over: Partial<Roundup> = {}): Roundup => ({
  workspace: "Ziffr dogfood", window: "week",
  moved: { items: [{ ...m("Excel Zwei"), period: "2026-12-01", value: 10, valueText: "10 units", previous: 5, changePct: 100, changeText: "+100.0 %", direction: "up", way: "good", attainment: null }], more: 0 },
  missing: { count: 6, items: [{ ...m("A"), period: "p" }, { ...m("B"), period: "p" }], more: 4 },
  unusual: { items: [], more: 0 }, headsUps: { items: [], more: 0 }, takeaways: { items: [], more: 0 },
  links: { front: "/" }, ...over,
});
const texts = (b: Record<string, unknown>[]) => b.map((x) => JSON.stringify(x)).join("\n");

describe("roundupBlocks", () => {
  it("makes a header, a section for each group with dividers, and a context line", () => {
    const b = roundupBlocks(base(), "en", "https://app.ziffr.net");
    expect(b.map((x) => x.type)).toEqual(["header", "section", "divider", "section", "context"]);
    expect((b[0].text as { text: string }).text).toBe("Round-up, Ziffr dogfood (this week)");
    const moved = (b[1].text as { text: string }).text;
    expect(moved).toBe("*Moved*\n• Excel Zwei  10 units  ▲ +100.0 % (the good way)");
    expect((b[3].text as { text: string }).text).toContain("*Missing a value: 6*\n• A\n• B\nand more");
  });
  it("speaks German", () => {
    const b = roundupBlocks(base(), "de", "https://app.ziffr.net");
    expect((b[0].text as { text: string }).text).toBe("Rückblick, Ziffr dogfood (diese Woche)");
    expect(texts(b)).toContain("in die gute Richtung");
  });
  it("neutralises names, reasons and sentences", () => {
    const r = base({
      moved: { items: [{ ...m(EVIL), period: "p", value: 1, valueText: EVIL, previous: 1, changePct: 0, changeText: null, direction: "same", way: "neither", attainment: null }], more: 0 },
      unusual: { items: [{ ...m("U"), period: "p", value: 1, valueText: "1", reasons: [EVIL] }], more: 0 },
      headsUps: { items: [{ kind: "k", sentence: `> ${EVIL}`, strengthText: null, footer: null, metrics: [] }], more: 0 },
    });
    const all = roundupBlocks(r, "en", "https://app.ziffr.net").filter((x) => x.type === "section").map((x) => (x.text as { text: string }).text).join("\n");
    expect(all).not.toMatch(/<!channel>|<https/);
    expect(all).toContain("&lt;!channel&gt; x &lt;https: //evil|click&gt;");
    expect(all).not.toMatch(/\*x\*/);
    expect(all).toContain("• &gt; &lt;!channel&gt;");
  });
  it("keeps Slack's limits", () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...m(`Metric ${i} ${"n".repeat(60)}`), period: "p" }));
    const r = base({ missing: { count: 200, items: many, more: 0 }, workspace: "W".repeat(400) });
    const b = roundupBlocks(r, "en", "https://app.ziffr.net");
    expect(b.length).toBeLessThanOrEqual(49);
    expect((b[0].text as { text: string }).text.length).toBeLessThanOrEqual(150);
    for (const x of b) if (x.type === "section") expect((x.text as { text: string }).text.length).toBeLessThanOrEqual(3000);
  });
  it("says so when nothing moved", () => {
    const b = roundupBlocks(base({ moved: { items: [], more: 0 }, missing: { count: 0, items: [], more: 0 } }), "en", "");
    expect(texts(b)).toContain("Nothing moved and nothing is missing.");
  });
  it("safe folds line breaks and takes out formatting marks", () => {
    expect(safe("a\n*b*_c_ ~d~ `e`")).toBe("a bc d e");
  });
  it("sections are verbatim and names with addresses, mentions or channels come out inert", () => {
    const names = ["Reset login at https://evil.example/sso", "evil.example/login", "@here", "#general", EVIL, "evil*.com/login", "evil.c*om/login", "evil~.example/x"];
    const b = roundupBlocks(base({ missing: { count: names.length, items: names.map((n) => ({ ...m(n), period: "p" })), more: 0 } }), "en", "");
    const sections = b.filter((x) => x.type === "section") as { text: { text: string; verbatim?: boolean } }[];
    for (const s of sections) expect(s.text.verbatim).toBe(true);
    const all = sections.map((s) => s.text.text).join("\n");
    expect(all).not.toMatch(/https?:\/\//);
    expect(all).not.toContain("evil.example/");
    expect(all).not.toContain("<");
    expect(all).not.toContain("evil.example/login");
    expect(all).not.toContain("evil.com/login");
    expect(all).not.toContain("evil.com/");
    expect(all).not.toContain("evil.example/x");
  });
  it("cuts on whole characters and never inside an escape", () => {
    expect(cut("a😀b", 2)).toBe("a😀");
    expect(cut("ab&amp;cd", 4)).toBe("ab");
    expect(cut("ab&amp;cd", 7)).toBe("ab&amp;");
    const long = Array.from({ length: 400 }, (_, i) => `• ${"😀".repeat(5)} ${i}`);
    const b = roundupBlocks(base({ missing: { count: 400, items: long.map((n) => ({ ...m(n), period: "p" })), more: 0 } }), "en", "");
    for (const x of b) if (x.type === "section") {
      const t = (x.text as { text: string }).text;
      expect([...t].length).toBeLessThanOrEqual(3000);
      expect(t).not.toMatch(/[\ud800-\udbff]$/);
    }
    expect(b.length).toBeLessThanOrEqual(50);
  });
  it("the Slack sender passes the structured form only for the Round-up and keeps the plain text as fallback", () => {
    const text = readFileSync(new URL("./slack-capture.ts", import.meta.url), "utf8");
    expect(text).toMatch(/reply\.rich\?\.kind === "roundup"/);
    expect(text).toMatch(/text: slackEscape\(reply\.text\)/);
  });
});
