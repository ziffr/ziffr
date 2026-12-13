// The Interview Form (GLOSSARY: Interview Form): nothing in the data block can leave it or run, the form has no way to the network and
// never writes markup from data, the command refuses what the form cannot number, and the ZIP holds only the public text and the form.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { fillForm, FORM_FILE, formDataMistakes, runInterviewForm, type FormData } from "./interview-form.js";
import type { RemoteDeps } from "./remote.js";
import { runSkill, ZIP_DESCRIPTION } from "./skill-cmd.js";

const template = readFileSync(FORM_FILE, "utf8");
const HOSTILE = "</script><script>alert(1)</script><!--<script><img src=x onerror=alert(1)> $& $' \u2028";
const data: FormData = {
  company: HOSTILE,
  round: 1,
  agreed: [{ n: 1, title: HOSTILE, lines: [HOSTILE] }],
  open: [{ n: 5, title: HOSTILE, why: HOSTILE, question: HOSTILE, items: [{ id: "5.1", text: HOSTILE }], options: [HOSTILE, "B"] }],
};
const block = (html: string) => /<script type="application\/json" id="data">\n([\s\S]*?)\n<\/script>/.exec(html)![1]!;
const scripts = (html: string) => html.match(/<\/?script/gi)!.length;

describe("filling the form", () => {
  it("keeps hostile text inside the data block and unchanged", () => {
    const html = fillForm(data);
    expect(block(html)).not.toContain("<");
    expect(JSON.parse(block(html))).toEqual(data);
    expect(scripts(html)).toBe(scripts(template));
    expect(html.replace(block(html), "{}").replace("\n{}\n", "{}")).toBe(template);
  });
  it("lets no other script or style run, and nothing leave the computer", () => {
    for (const tag of ["script", "style"]) {
      const inner = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(template)![1]!;
      expect(template).toContain(`${tag}-src 'sha256-${createHash("sha256").update(inner).digest("base64")}'`);
    }
    expect(template).toContain("default-src 'none'");
    expect(template).toContain("form-action 'none'");
    expect(template).not.toMatch(/https?:|src=|href=|@import|url\(|fetch\(|XMLHttpRequest|localStorage/);
  });
  it("never turns data into markup", () => {
    expect(template).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  });
});

describe("showcase interview-form", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "interview-"));
  it("writes one file per round and does not overwrite", () => {
    const d = dir();
    writeFileSync(join(d, "a.json"), JSON.stringify(data));
    expect(runInterviewForm(["a.json"], d).code).toBe(0);
    expect(readFileSync(join(d, "interview-form-round-1.html"), "utf8")).toBe(fillForm(data));
    expect(runInterviewForm(["a.json"], d).code).toBe(1);
    expect(runInterviewForm(["a.json", "--force"], d).code).toBe(0);
    expect(runInterviewForm(["a.json", "--out", "b.html"], d).code).toBe(0);
    expect(existsSync(join(d, "b.html"))).toBe(true);
  });
  it("prints the blank form, and usage for anything else", () => {
    expect(`${runInterviewForm(["--template"], "/").out[0]}\n`).toBe(template);
    for (const args of [[], ["a.json", "b.json"], ["a.json", "--out"], ["--bogus"]]) expect(runInterviewForm(args, "/").code).toBe(2);
  });
  it("names what is wrong with the data", () => {
    const d = dir();
    writeFileSync(join(d, "a.json"), "not json");
    expect(runInterviewForm(["a.json"], d).out[0]).toContain("could not be read");
    expect(formDataMistakes({ company: "x", round: 1, open: [], extra: 1 })).toHaveLength(1);
    const q = { n: 5, title: "t", items: [{ id: "6.1", text: "x" }] };
    expect(formDataMistakes({ company: "x", round: 1, open: [q, q] }).join(" ")).toMatch(/appears twice[\s\S]*|must be numbered/);
    expect(formDataMistakes({ company: "x", round: 1, open: [q] })[0]).toContain("must be numbered 5.1");
  });
});

describe("showcase skill zip", () => {
  const deps: RemoteDeps = { fetch: async () => { throw new Error("no network"); }, env: { ZIFFR_SHOWCASE_KEY: "zsk_fakekeyfakekeyfakekey" }, sleep: async () => {}, progress: () => {}, now: () => 0, checkMode: false };
  it("packs the public skill and the form, with a description claude.ai takes", async () => {
    const d = mkdtempSync(join(tmpdir(), "zip-"));
    expect((await runSkill(["zip"], deps, d)).code).toBe(0);
    const files = unzipSync(readFileSync(join(d, "showcase-file-skill.zip")));
    expect(Object.keys(files).filter((f) => !f.endsWith("/")).sort()).toEqual(["showcase-file/SKILL.md", "showcase-file/interview-form.html"]);
    expect(strFromU8(files["showcase-file/interview-form.html"]!)).toBe(template);
    const description = /^description: (.*)$/m.exec(strFromU8(files["showcase-file/SKILL.md"]!))![1]!;
    expect(JSON.parse(description)).toBe(ZIP_DESCRIPTION);
    expect(ZIP_DESCRIPTION.length).toBeLessThanOrEqual(200);
    expect((await runSkill(["zip"], deps, d)).code).toBe(1);
    expect((await runSkill(["zip", "--force"], deps, d)).code).toBe(0);
    expect((await runSkill(["print", "--out", "x"], deps, d)).code).toBe(2);
  });
});

describe("the form's script", () => {
  it("is valid JavaScript", () => {
    const code = /<script>([\s\S]*?)<\/script>/.exec(template)![1]!;
    expect(() => new Script(code)).not.toThrow();
  });
});
