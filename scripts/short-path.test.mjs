// The short path decision (short-path.mjs): what may skip the heavy checks and what may not. Each case builds a real
// repository, commits a base, changes files and asks.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

import { applyNumstat, shortPath } from "./short-path.mjs";

const BASE = {
  "packages/core/src/retention-words.ts": `export const A = "Keep your numbers safe.";\n`,
  "docs/user-guide/16-workspace-settings.md": "# Settings\nText here.\n",
  "GLOSSARY.md": "# Glossary\n",
  "packages/sdk/README.md": "# SDK\n",
  "supabase/migrations/1_a.sql": "select 1;\n",
  "pnpm-lock.yaml": "a: 1\n",
  "docs/reference/api.md": "generated\n",
};

/** Make a repository with BASE committed, apply `change` (path -> content, or null to delete) and ask. */
function ask(change, { binary = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "short-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, stdio: "pipe" });
  const put = (files) => {
    for (const [p, c] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), c);
    }
  };
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.test");
  git("config", "user.name", "t");
  put(BASE);
  git("add", "-A");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "pr");
  put(Object.fromEntries(Object.entries(change).filter(([, c]) => c !== null)));
  if (binary) writeFileSync(join(dir, "docs/pic.md"), Buffer.from([0, 1, 2, 0, 255, 0]));
  git("add", "-A");
  for (const [p, c] of Object.entries(change)) if (c === null) git("rm", "-q", p);
  git("commit", "-qm", "pr");
  return shortPath("main", { cwd: dir });
}

test("a guide sentence, a glossary line, a readme line and a release note take the short path", () => {
  const r = ask({
    "docs/user-guide/16-workspace-settings.md": "# Settings\nBetter text here, see [the API](https://example.test) or run `pnpm x`.\n",
    "GLOSSARY.md": "# Glossary\n\nTerm.\n",
    "packages/sdk/README.md": "# SDK\nMore.\n",
    ".changeset/x.md": "---\n---\nA word.\n",
  });
  assert.equal(r.short, true, r.reason);
});

test("two words in a words table do not: screen text is code and takes the normal path", () => {
  assert.equal(ask({ "packages/core/src/retention-words.ts": `export const A = "Keep your figures safe.";\n` }).short, false);
  assert.equal(ask({ "apps/web/src/app/page.tsx": "x\n", "packages/core/src/a.test.ts": "x\n" }).short, false);
});

test("a migration, a pipeline file, a script, a lockfile, a manifest, the image and the paid code do not", () => {
  for (const file of ["supabase/migrations/1_a.sql", ".github/workflows/ci.yml", "scripts/short-path.mjs", "pnpm-lock.yaml", "packages/core/package.json", "docker/compose.yml", "ee/x/README.md", "packages/core/src/a.db.test.ts"]) {
    assert.equal(ask({ [file]: "changed\n" }).short, false, file);
  }
});

test("generated reference, automations and a non-Markdown file under docs do not", () => {
  for (const file of ["docs/reference/api.md", "docs/automations/a.md", "docs/automations/excel-feed.json", "docs/notes.txt", "README.txt"]) assert.equal(ask({ [file]: "x\n" }).short, false, file);
});

test("more than 60 changed lines, or more than 8 files, do not", () => {
  const long = Array.from({ length: 61 }, (_, i) => `line ${i}`).join("\n") + "\n";
  assert.equal(ask({ "GLOSSARY.md": long }).short, false);
  const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`docs/n${i}.md`, "x\n"]));
  assert.equal(ask(many).short, false);
  const ok = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`docs/n${i}.md`, "x\n"]));
  assert.equal(ask(ok).short, true);
});

test("a deleted document and a binary file do not", () => {
  assert.equal(ask({ "GLOSSARY.md": null }).short, false);
  assert.equal(ask({}, { binary: true }).short, false);
});

test("markup that could run in a guide chapter does not", () => {
  assert.equal(ask({ "docs/user-guide/16-workspace-settings.md": "# S\n<img src=x onerror=alert(1)>\n" }).short, false);
  assert.equal(ask({ "docs/user-guide/16-workspace-settings.md": "# S\n<script>x</script>\n" }).short, false);
  assert.equal(ask({ "docs/user-guide/16-workspace-settings.md": "# S\n[x](javascript:alert(1))\n" }).short, false);
});

const G = "docs/user-guide/16-workspace-settings.md";

test("raw tags, character references and unsafe link schemes do not", () => {
  for (const line of [
    "[x](javascript&colon;alert(1))",
    '<a href="jav&#x61;script:alert(1)">x</a>',
    '<meta http-equiv="refresh" content="0;url=https://x.test">',
    "[x](data:text/plain;base64,AAAA)",
    "[x](vbscript:msgbox)",
    "[x](file:///etc/passwd)",
    "[x]( java\tscript:alert(1))",
    "[x]: file:///etc/passwd",
    "<file:///etc/passwd>",
    "[x](",
    "[x]:",
    "a&Tab;b",
    "Use <img src=x> here",
    "<!-- hidden -->",
    "an `escaped \\` tick <b>",
  ]) assert.equal(ask({ [G]: `# S\n${line}\n` }).short, false, line);
});

test("ordinary sentences still take the short path", () => {
  for (const line of [
    "If a < b and b > c, then a < c.",
    "See [the guide](../guide.md#top), [site](https://example.test/a?b=1), [mail](mailto:a@example.test) and [here](#anchor).",
    "Visit <https://example.test> or <mailto:a@example.test>.",
    "[ref]: https://example.test/x",
    "Tom & Jerry cost 5 &amp; 6.",
  ]) assert.equal(ask({ [G]: `# S\n${line}\n` }).short, true, line);
});

test("raw tags and unsafe definitions are refused wherever they hide", () => {
  for (const line of [
    'x <img src="a`" onerror=x> `b` `',
    "Use `<token>` here.",
    "> [x]: javascript:alert(1)",
    "- [x]: data:text/plain,a",
    "1. [x]: vbscript:a",
    "> > [x]: javascript:alert(1)",
    "- > 1) [x]: data:a,b",
    "text [x]: data:a,b",
    "> [x]:",
    "- [x](",
  ]) assert.equal(ask({ [G]: `# S\n${line}\n` }).short, false, line);
});

test("a size line that matches no file does not", () => {
  const entries = [{ path: "GLOSSARY.md", added: 0, removed: 0, binary: false }];
  assert.equal(applyNumstat(entries, ["1\t0\tOTHER.md"]).short, false);
  assert.equal(applyNumstat(entries, ["1\t0\tGLOSSARY.md"]), null);
});

test("a diff that cannot be read does not", () => {
  assert.equal(shortPath("no-such-ref", { cwd: tmpdir() }).short, false);
});
