// `showcase skill` (GLOSSARY: Showcase File): the text comes from the server when a key is at hand, falls back to the packaged copy with a
// note, is cleaned of control characters, and the stub is written without overwriting a different skill.
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RemoteDeps } from "./remote.js";
import { runSkill } from "./skill-cmd.js";
import { SKILL_TEXT, SKILL_VERSION, STUB_TEXT } from "./skill.generated.js";

const deps = (env: Record<string, string>, fetchImpl?: typeof fetch): RemoteDeps => ({ fetch: fetchImpl ?? (async () => { throw new Error("no network"); }), env, sleep: async () => {}, progress: () => {}, now: () => 0, checkMode: false });
const KEY = { ZIFFR_SHOWCASE_KEY: "zsk_fakekeyfakekeyfakekey" };
const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("showcase skill print", () => {
  it("prints the packaged copy with no key", async () => {
    const r = await runSkill(["print"], deps({}), "/");
    expect(r.code).toBe(0);
    expect(r.out.join("\n")).toBe(SKILL_TEXT.replace(/\n+$/, ""));
    expect(r.notes).toEqual([]);
  });
  it("prints the server's text, cleaned, when a key is set", async () => {
    const r = await runSkill(["print"], deps(KEY, answer({ version: "0123456789", text: "---\nname: x\n---\nhello\u001b[31m" })), "/");
    expect(r.out[0]).toContain("hello[31m");
    expect(r.out[0]).not.toContain("\u001b");
  });
  it("falls back with a note when the server fails or sends rubbish", async () => {
    for (const f of [undefined, answer({}, 500), answer({ version: "no", text: "x" })]) {
      const r = await runSkill(["print"], deps(KEY, f), "/");
      expect(r.out[0]).toBe(SKILL_TEXT.replace(/\n+$/, ""));
      expect(r.notes[0]).toContain("packaged with this command");
    }
  });
  it("never sends the key anywhere but the server's skill address", async () => {
    let seen = "";
    await runSkill(["print", "--server", "http://localhost:3000"], deps(KEY, (async (u: string) => { seen = u; return new Response("{}"); }) as unknown as typeof fetch), "/");
    expect(seen).toBe("http://localhost:3000/api/showcase/v1/skill");
  });
});

describe("showcase skill version and install", () => {
  it("names the version and where it comes from", async () => {
    expect((await runSkill(["version"], deps({}), "/")).out[0]).toBe(`Skill version ${SKILL_VERSION} (packaged with this command).`);
  });
  it("writes the stub, runs again, and refuses to replace a different skill", async () => {
    const dir = mkdtempSync(join(tmpdir(), "skill-"));
    expect((await runSkill(["install"], deps({}), dir)).code).toBe(0);
    const file = join(dir, ".claude", "skills", "showcase-file", "SKILL.md");
    expect(readFileSync(file, "utf8")).toBe(STUB_TEXT);
    expect((await runSkill(["install"], deps({}), dir)).code).toBe(0);
    writeFileSync(file, "my own skill");
    expect((await runSkill(["install"], deps({}), dir)).code).toBe(1);
    expect(readFileSync(file, "utf8")).toBe("my own skill");
    expect((await runSkill(["install", "--force"], deps({}), dir)).code).toBe(0);
    const home = mkdtempSync(join(tmpdir(), "home-"));
    mkdirSync(home, { recursive: true });
    expect((await runSkill(["install", "--user"], deps({}), dir, home)).code).toBe(0);
    expect(readFileSync(join(home, ".claude", "skills", "showcase-file", "SKILL.md"), "utf8")).toBe(STUB_TEXT);
  });
  it("shows usage for anything else", async () => {
    expect((await runSkill(["bogus"], deps({}), "/")).code).toBe(2);
  });
});
