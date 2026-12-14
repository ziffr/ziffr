// The handover document and the comments rule (GLOSSARY: Showcase File): the examples carry comments and still parse to the same
// file; the handover is customer-facing and never leaks a seed, a comment, `meta.note` or brief text.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShowcaseText } from "./check.js";
import { handover } from "./handover.js";
import { run } from "./run.js";

const root = fileURLToPath(new URL("../../../docs/guides/examples/showcases/", import.meta.url));
const NAMES = ["fund", "kestrel-precision", "boreal-chemicals", "alpenflug-rescue"];
const read = (name: string) => readFileSync(join(root, name, "showcase.json"), "utf8");
const logo = (name: string) => (p: string) => { try { return new Uint8Array(readFileSync(join(root, name, p))); } catch { return undefined; } };
const withoutComments = (text: string) => text.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

describe("comments in the example files", () => {
  for (const name of NAMES) {
    it(`${name} carries comments and means the same without them`, () => {
      const text = read(name);
      expect(text.split("\n").filter((l) => /^\s*\/\//.test(l)).length).toBeGreaterThanOrEqual(5);
      const withC = checkShowcaseText(text, { readFile: logo(name) });
      const without = checkShowcaseText(withoutComments(text), { readFile: logo(name) });
      expect(withC.mistakes).toEqual([]);
      expect(withC.expanded).toEqual(without.expanded);
    });
  }
});

describe("the handover document", () => {
  const fund = checkShowcaseText(read("fund"), { readFile: logo("fund") }).expanded!;
  const text = handover(fund).join("\n");

  it("never prints the interview's proposal", () => {
    const with_ = handover({ ...fund, proposal: { industry: "other", useType: "portfolio", kpis: [{ n: 1, name: "Zzz proposed only", unit: "number", polarity: "higher" }] } }).join("\n");
    expect(with_).toBe(text);
  });

  it("says what it is, with the disclaimer in every section, and keeps the customer's parts", () => {
    expect(text).toContain("## What you are looking at");
    expect(text).toContain("## How to look around");
    expect(text).toContain("### A guided tour");
    expect(text).toContain("## What each number would be in your company");
    expect(text).toContain("## What setting up the real Ziffr would involve");
    expect(text).toContain("Made by Ziffr, version 1.0, licence MIT.");
    expect(text).toContain("Managing Partner");
    expect(text.split("Everything in this document").length - 1).toBeGreaterThanOrEqual(6);
  });

  it("leaks no seed, comment, note or brief text", () => {
    const planted = JSON.parse(JSON.stringify(fund));
    planted.meta.note = "SECRET-NOTE internal";
    planted.workspaces[0].metrics[0].seed = 424242;
    const out = handover(planted).join("\n");
    for (const forbidden of ["SECRET-NOTE", "424242", "seed", "brief story", "workaround", "structure:", "numbers:", "Stand-in while"]) expect(out).not.toContain(forbidden);
    expect(text).not.toMatch(/\/\/|brief:/);
  });

  it("writes handover.md from the command and never the brief", () => {
    const dir = mkdtempSync(join(tmpdir(), "handover-"));
    try {
      cpSync(join(root, "fund"), dir, { recursive: true });
      const result = run(["handover", dir]);
      expect(result.code).toBe(0);
      const written = readFileSync(join(dir, "handover.md"), "utf8");
      expect(written).toBe(`${text}\n`);
      expect(written).not.toContain("What the demo must show");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses to write through a link", () => {
    const dir = mkdtempSync(join(tmpdir(), "handover-"));
    try {
      cpSync(join(root, "fund"), dir, { recursive: true });
      const victim = join(dir, "victim.txt");
      writeFileSync(victim, "keep");
      symlinkSync(victim, join(dir, "handover.md"));
      expect(run(["handover", dir]).code).toBe(1);
      expect(readFileSync(victim, "utf8")).toBe("keep");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a dangling link and creates nothing behind it", () => {
    const dir = mkdtempSync(join(tmpdir(), "handover-"));
    try {
      cpSync(join(root, "fund"), dir, { recursive: true });
      const missing = join(dir, "not-there.txt");
      symlinkSync(missing, join(dir, "handover.md"));
      expect(run(["handover", dir]).code).toBe(1);
      expect(existsSync(missing)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
