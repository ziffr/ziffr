// The repository config and `meta` (GLOSSARY: Showcase File; spec 0102 ticket 2): hostile input in, plain mistakes out.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkShowcase } from "./check.js";
import { escapeMarkdown, githubAnnotations } from "./github-format.js";
import { checkRepoConfig } from "./repo-config.js";
import { run } from "./run.js";

const has = (folders: string[]) => (f: string) => folders.includes(f);
const config = (extra = "", entry = "") => `version: 1\nserver: https://showcase.ziffr.net\nshowcases:\n  - folder: orion/fund\n    id: orion-fund\n${entry}${extra}`;
const check = (text: string, folders = ["orion/fund"]) => checkRepoConfig(text, { hasShowcase: has(folders) });
const messages = (text: string, folders?: string[]) => check(text, folders).mistakes.map((m) => m.message).join("\n");

describe("ziffr-showcase.yml", () => {
  it("accepts the shape of the spec and fills in the defaults", () => {
    const r = check(config("    branch: main\n    preview: true\n    expires: 60d\n"));
    expect(r.ok).toBe(true);
    expect(r.config?.showcases[0]).toEqual({ folder: "orion/fund", id: "orion-fund", branch: "main", preview: true, expires: "60d" });
    expect(check(config()).config?.showcases[0]).toMatchObject({ branch: "main", preview: false });
  });
  it("says a missing folder, a folder without showcase.json, and a duplicate", () => {
    expect(messages(config(), [])).toContain("does not exist or holds no showcase.json");
    const two = `${config()}  - folder: orion/fund\n    id: other\n`;
    expect(messages(two)).toContain("is named twice");
  });
  it("refuses a folder that leaves the repository", () => {
    for (const bad of ["../x", "a/../../x", "/etc", "C:/x", "a\\\\b", "a//b", "./a", ".git/hooks"]) {
      const r = check(`version: 1\nshowcases:\n  - folder: ${JSON.stringify(bad)}\n    id: ok\n`, [bad]);
      expect(r.ok, bad).toBe(false);
      expect(r.mistakes[0]!.message, bad).toContain("is not allowed");
    }
  });
  it("holds an id to 20 characters and to one name per folder", () => {
    expect(check(config().replace("orion-fund", "a".repeat(20))).ok).toBe(true);
    expect(messages(config().replace("orion-fund", "a".repeat(21)))).toContain("20 characters");
    expect(messages(config().replace("orion-fund", "Orion_Fund"))).toContain("lower case");
    const dup = `${config()}  - folder: orion/two\n    id: orion-fund\n`;
    expect(messages(dup, ["orion/fund", "orion/two"])).toContain("is used twice");
  });
  it("refuses a key shape and a credential name, whatever else it says", () => {
    expect(messages(config("    token: abc\n"))).toContain("named like a credential");
    expect(messages(config().replace("https://showcase.ziffr.net", "https://u:pw@showcase.ziffr.net"))).toMatch(/password|web address/);
    const key = `zk_0123456789ab_${"A".repeat(24)}`;
    const r = check(config(`    branch: ${key}\n`));
    expect(r.ok).toBe(false);
    expect(r.mistakes.some((m) => m.message.includes("Feed Key or an Access Key"))).toBe(true);
    expect(r.mistakes.find((m) => m.message.includes("Feed Key"))?.line).toBe(6);
  });
  it("is closed: unknown keys, wrong version, odd server", () => {
    expect(messages(config("    colour: red\n"))).toContain("is not a key");
    expect(messages(config().replace("version: 1", "version: 2"))).toContain("`version` must be 1");
    expect(messages(config().replace("version: 1", "version: 1\nextra: x"))).toContain("is not a key");
    expect(messages(config().replace("https://showcase.ziffr.net", "ftp://x"))).toContain("`server`");
    expect(messages(config("    expires: 0d\n"))).toContain("`expires`");
    expect(messages(config("    expires: 400d\n"))).toContain("`expires`");
    expect(messages(config("    preview: yes please\n"))).toContain("`preview`");
    expect(messages(config("    branch: ../x\n"))).toContain("`branch`");
  });
  it("refuses hostile YAML: anchors, aliases, tags, merges, duplicate keys, huge files", () => {
    const hostile = [
      "version: 1\nshowcases: &a\n  - folder: orion/fund\n    id: x\nmore: *a\n",
      "version: 1\nshowcases: !!js/function 'x'\n",
      "base: &b {folder: orion/fund, id: x}\nversion: 1\nshowcases:\n  - <<: *b\n",
      "version: 1\nversion: 1\nshowcases: []\n",
      `${"a: &x [*x]\n".repeat(3)}`,
      "version: 1\nshowcases:\n  - folder: [[[[[[[[\n",
    ];
    for (const text of hostile) {
      const r = check(text);
      expect(r.ok, text).toBe(false);
      expect(r.mistakes.length, text).toBeGreaterThan(0);
    }
    const big = check(`version: 1\n# ${"x".repeat(20_000)}\n`);
    expect(big.mistakes[0]!.message).toContain("larger than");
    expect(check("").ok).toBe(false);
    expect(check("- a\n- b\n").ok).toBe(false);
    expect(check(`version: 1\nshowcases:\n${"  - {folder: a, id: a}\n".repeat(51)}`, ["a"]).mistakes[0]!.message).toContain("at most 50");
  });
});

describe("meta version and label", () => {
  const file = (meta: unknown) => ({ format: "ziffr.showcase/1", meta, organisation: { name: "X" }, workspaces: [{ slug: "xx", name: "X", metrics: [{ id: "m", name: "M", shape: "flat" }] }] });
  it("takes a version of 32 and a label of 80, no more", () => {
    expect(checkShowcase(file({ version: "v".repeat(32), label: "l ".repeat(40) })).ok).toBe(true);
    expect(checkShowcase(file({ version: "v".repeat(33) })).mistakes[0]!.path).toBe("meta.version");
    expect(checkShowcase(file({ label: "l ".repeat(41) })).mistakes[0]!.path).toBe("meta.label");
    expect(checkShowcase(file({ label: "" })).ok).toBe(false);
    expect(checkShowcase(file({ labels: "x" })).ok).toBe(false);
  });
});

describe("hostile text comes out inert", () => {
  const nasty = "<img src=x onerror=1> @everyone ::error::pwned\n::set-output name=x::y [a](https://evil) `x`";
  it("in a comment", () => {
    const out = escapeMarkdown(nasty);
    expect(out).not.toMatch(/[<>\n]/);
    expect(out).not.toContain("@everyone");
    expect(out).not.toContain("](https");
    expect(out).not.toContain("https://");
  });
  it("in an annotation", () => {
    const lines = githubAnnotations("a:b,c.yml", [{ path: "x", line: 3, message: nasty, fix: "50% done\r\nnow" }]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[\r\n]/);
    expect(lines[0]).toContain("file=a%3Ab%2Cc.yml,line=3,title=x::");
    expect(lines[0]).toContain("%0A::set-output");
    expect(lines[0]).toContain("50%25 done%0D%0Anow");
  });
});

describe("showcase repo check", () => {
  const dir = mkdtempSync(join(tmpdir(), "repo-"));
  mkdirSync(join(dir, "orion/fund"), { recursive: true });
  writeFileSync(join(dir, "orion/fund/showcase.json"), "{}");
  mkdirSync(join(dir, "elsewhere"));
  writeFileSync(join(dir, "elsewhere/showcase.json"), "{}");
  it("reads the file at the root", () => {
    expect(run(["repo", "check", dir]).code).toBe(2);
    writeFileSync(join(dir, "ziffr-showcase.yml"), config());
    expect(run(["repo", "check", dir]).out[0]).toContain("is valid: 1 Showcase");
    expect(JSON.parse(run(["repo", "check", dir, "--json"]).out[0]).ok).toBe(true);
  });
  it("does not follow a link out of the repository", () => {
    const outside = mkdtempSync(join(tmpdir(), "outside-"));
    writeFileSync(join(outside, "showcase.json"), "{}");
    symlinkSync(outside, join(dir, "linked"));
    writeFileSync(join(dir, "ziffr-showcase.yml"), "version: 1\nshowcases:\n  - folder: linked\n    id: l\n");
    const r = run(["repo", "check", dir]);
    expect(r.code).toBe(1);
    expect(r.out.join("\n")).toContain("does not exist or holds no showcase.json");
    expect(run(["repo", "check", dir, "--format", "github"]).out[0]).toMatch(/^::error file=ziffr-showcase\.yml,line=\d+/);
  });
  it("is checked as a command with the format flag", () => {
    expect(run(["check", join(dir, "orion/fund"), "--format", "github"]).out[0]).toContain("::error file=");
    expect(run(["check", dir, "--format", "xml"]).code).toBe(2);
  });
});
