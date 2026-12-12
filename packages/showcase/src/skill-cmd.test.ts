// `showcase skill` (GLOSSARY: Showcase File): the text comes from the server when a key is at hand, falls back to the packaged copy with a
// note, is cleaned of control characters, and the stub is written without overwriting a different skill.
import { mkdtempSync, statSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RemoteDeps } from "./remote.js";
import { runSkill } from "./skill-cmd.js";
import { SKILL_TEXT, SKILL_VERSION, STUB_TEXT } from "./skill.generated.js";

const deps = (env: Record<string, string>, fetchImpl?: typeof fetch): RemoteDeps => ({ fetch: fetchImpl ?? (async () => { throw new Error("no network"); }), env, sleep: async () => {}, progress: () => {}, now: () => 0, checkMode: false });
const home = () => mkdtempSync(join(tmpdir(), "skillhome-"));
const KEY = { ZIFFR_SHOWCASE_KEY: "zsk_fakekeyfakekeyfakekey" };
const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("showcase skill print", () => {
  it("prints the packaged copy with no key", async () => {
    const r = await runSkill(["print"], deps({}), "/", home());
    expect(r.code).toBe(0);
    expect(r.out.join("\n")).toBe(SKILL_TEXT.replace(/\n+$/, ""));
    expect(r.notes).toEqual([]);
  });
  it("prints the server's text, cleaned, when a key is set", async () => {
    const r = await runSkill(["print"], deps(KEY, answer({ version: "0123456789", text: "---\nname: x\n---\nhello\u001b[31m" })), "/", home());
    expect(r.out[0]).toContain("hello[31m");
    expect(r.out[0]).not.toContain("\u001b");
  });
  it("falls back with a note when the server fails or sends rubbish", async () => {
    for (const f of [undefined, answer({}, 500), answer({ version: "no", text: "x" })]) {
      const r = await runSkill(["print"], deps(KEY, f), "/", home());
      expect(r.out[0]).toBe(SKILL_TEXT.replace(/\n+$/, ""));
      expect(r.notes[0]).toContain("packaged with this command");
    }
  });
  it("never sends the key anywhere but the server's skill address", async () => {
    let seen = "";
    await runSkill(["print", "--server", "http://localhost:3000"], deps(KEY, (async (u: string) => { seen = u; return new Response("{}"); }) as unknown as typeof fetch), "/", home());
    expect(seen).toBe("http://localhost:3000/api/showcase/v1/skill");
  });
});

describe("showcase skill tiers and the short cache", () => {
  const tiered = (body: unknown, counter = { n: 0 }) => ((async () => { counter.n++; return new Response(JSON.stringify(body)); }) as unknown as typeof fetch);
  it("says which tier it got, and why when it is the basic one", async () => {
    const partner = await runSkill(["print"], deps(KEY, tiered({ version: "0123456789", text: "rich fakekey text", tier: "partner" })), "/", home());
    expect(partner.notes[0]).toContain("richer Partner text");
    const basic = await runSkill(["print"], deps(KEY, tiered({ version: "0123456789", text: "basic", tier: "basic", why: "This server has no richer text set up." })), "/", home());
    expect(basic.notes.join(" ")).toContain("basic text");
    expect(basic.notes.join(" ")).toContain("no richer text");
  });
  it("keeps the answer briefly, then asks again and says when the version changed", async () => {
    const h = home();
    const counter = { n: 0 };
    let t = 0;
    const d = (body: unknown) => ({ ...deps(KEY, tiered(body, counter)), now: () => t });
    await runSkill(["print"], d({ version: "aaaaaaaaaa", text: "one", tier: "partner" }), "/", h);
    t = 60_000;
    const again = await runSkill(["print"], d({ version: "bbbbbbbbbb", text: "two", tier: "partner" }), "/", h);
    expect(counter.n).toBe(1);
    expect(again.out[0]).toBe("one");
    t = 10 * 60_000;
    const later = await runSkill(["print"], d({ version: "bbbbbbbbbb", text: "two", tier: "partner" }), "/", h);
    expect(counter.n).toBe(2);
    expect(later.out[0]).toBe("two");
    expect(later.notes.join(" ")).toContain("aaaaaaaaaa is now bbbbbbbbbb");
  });
});

describe("the cache belongs to one key", () => {
  it("is not given to another key, and is written for its owner only", async () => {
    const h = home();
    let n = 0;
    const f = (async () => { n++; return new Response(JSON.stringify({ version: "aaaaaaaaaa", text: "rich fakekey", tier: "partner" })); }) as unknown as typeof fetch;
    await runSkill(["print"], deps(KEY, f), "/", h);
    expect(statSync(join(h, ".cache", "ziffr-showcase", "skill.json")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(h, ".cache", "ziffr-showcase", "skill.json"), "utf8")).not.toContain("fakekeyfakekey");
    await runSkill(["print"], deps(KEY, f), "/", h);
    expect(n).toBe(1);
    await runSkill(["print"], deps({ ZIFFR_SHOWCASE_KEY: "zsk_fakekeyotherotherother" }, f), "/", h);
    expect(n).toBe(2);
  });
});

describe("showcase skill version and install", () => {
  it("names the version and where it comes from", async () => {
    expect((await runSkill(["version"], deps({}), "/", home())).out[0]).toBe(`Skill version ${SKILL_VERSION} (packaged with this command).`);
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
    expect((await runSkill(["bogus"], deps({}), "/", home())).code).toBe(2);
  });
});
