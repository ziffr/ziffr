// The Metric File page, its template and its entry points (GLOSSARY: Metric File; spec 0115): not found for anyone who may not
// use it and in the demo; the template is written with the cell rule; the screen shows the refusal of a file in an alert.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { textCell } from "@ziffr/core/csv-cells";

const state = vi.hoisted(() => {
  // The pages import the database client at load; a made-up address is enough, as nothing here gets as far as a query.
  process.env.SUPABASE_URL = "http://127.0.0.1:1";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "not-a-key";
  return { actor: null as unknown, demo: false };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => state.actor }));
vi.mock("@/lib/auth", () => ({ isDemo: async () => state.demo }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
// The page's frame and screen are not under test: a light stand-in keeps this to the decision.
vi.mock("@/components/page-templates", () => ({ FormPage: () => null }));
vi.mock("./screen", () => ({ MetricFileScreen: () => null }));

const as = (over: Record<string, unknown>) => ({ personId: "p", workspaceId: 1, role: "owner", ...over });
const WHO: [string, unknown, boolean][] = [
  ["a Member", as({ role: "member" }), false], ["a Guest", as({ role: "guest" }), false], ["no person", as({ personId: null }), false], ["an Owner", as({}), true], ["an Admin", as({ role: "admin" }), true],
];

describe("the Metric File page", () => {
  beforeEach(() => { state.demo = false; });
  for (const [who, actor, may] of WHO) {
    it(`${may ? "renders" : "is not found"} for ${who}`, async () => {
      state.actor = actor;
      const { default: Page } = await import("./page");
      if (may) await expect(Page()).resolves.toBeTruthy(); else await expect(Page()).rejects.toThrow("NOT_FOUND");
    });
  }
  it("is not found in the demo, even for an Owner", async () => {
    state.actor = as({}); state.demo = true;
    const { default: Page } = await import("./page");
    await expect(Page()).rejects.toThrow("NOT_FOUND");
  });
});

describe("the template route", () => {
  beforeEach(() => { state.demo = false; });
  it("is not found for a non-admin and in the demo", async () => {
    const { GET } = await import("./template/route");
    state.actor = as({ role: "member" });
    await expect(GET()).rejects.toThrow("NOT_FOUND");
    state.actor = as({}); state.demo = true;
    await expect(GET()).rejects.toThrow("NOT_FOUND");
  });
  it("sends a private, uncached CSV with a byte order mark, written with the cell rule", async () => {
    state.actor = as({ role: "admin" });
    const { GET } = await import("./template/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    // text() drops the mark when it decodes, so the bytes are read.
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes).slice(1);
    expect(text.startsWith(`${textCell("Name")},${textCell("Description")},`)).toBe(true);
    const lines = text.split("\r\n").filter(Boolean);
    // Header, one example row and one notes row; the reader skips the last (see the core's template test).
    expect(lines).toHaveLength(3);
    expect(lines[2].startsWith(textCell("Notes, not read: this row is help and is skipped. Delete it or keep it."))).toBe(true);
    // Every cell of the first two rows is exactly what textCell makes of its text: a cell is never written by hand.
    for (const line of lines.slice(0, 2)) for (const cell of line.split(",")) expect(cell).toBe(textCell(cell.replace(/^"|"$/g, "").replace(/""/g, '"')));
  });
});

describe("the entry points and the screen (source checks)", () => {
  const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
  it("offers the buttons and the link only to who may use it, and not in the demo", () => {
    // The Metrics list has one "New metric" button; the file is reached from step 1 of the new-Metric page.
    expect(src("../../page.tsx")).not.toContain("/metrics/new/from-file");
    expect(src("../new-metric.tsx")).toMatch(/fromFile=\{!onboarding && !copy && mayUseMetricFile\(actor\) && !demo\}/);
    expect(src("../name-start.tsx")).toMatch(/\{fromFile && \(\s*<Link href="\/metrics\/new\/from-file"/);
  });
  it("shows the refusal of a file in an alert", () => {
    expect(src("./screen.tsx")).toMatch(/\{error && <p role="alert"[^>]*>\{error\}<\/p>\}/);
  });
});
