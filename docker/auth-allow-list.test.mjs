// Run with `node --test docker/auth-allow-list.test.mjs`. Checks the allow list for Auth against a small copy of
// GoTrue's glob rules (gobwas/glob with "." and "/" as separators): a double star matches anything, "\?" a literal "?".
import { test } from "node:test";
import assert from "node:assert/strict";
import { authAllowList } from "./auth-allow-list.mjs";

const STAR = "\u0001";
const QUESTION = "\u0002";
const matches = (list, url) =>
  list.split(",").some((glob) => {
    const marked = glob.split("**").join(STAR).split("\\?").join(QUESTION);
    const escaped = marked.replace(/[.+^${}()|[\]\\*?]/g, "\\$&");
    const re = escaped.split(STAR).join("[\\s\\S]*").split(QUESTION).join("\\?");
    return new RegExp(`^${re}$`).test(url);
  });

const site = "https://app.example.com";
const admin = "https://admin.example.com";

test("without an Admin Address the list is the main callback only", () => {
  assert.equal(authAllowList(site, ""), `${site}/auth/callback`);
});

test("with an Admin Address the list names its callback, bare and with next", () => {
  assert.equal(authAllowList(site, admin), `${site}/auth/callback,${admin}/auth/callback,${admin}/auth/callback\\?next=**`);
});

test("the Admin Address callback matches with a next path, and nothing else does", () => {
  const list = authAllowList(site, admin);
  for (const ok of [
    `${admin}/auth/callback`,
    `${admin}/auth/callback?next=%2Finstallation`,
    `${admin}/auth/callback?next=%2F`,
    `${admin}/auth/callback?next=%2Finstallation%2Fusers.x`,
  ]) {
    assert.ok(matches(list, ok), ok);
  }
  for (const bad of [
    `${admin}/other`,
    `${admin}/auth/callbackX?next=%2F`,
    `${admin}/auth/callback/x?next=%2F`,
    `${admin}/auth/callbackXnext=%2F`,
    `https://evil.example.com/auth/callback?next=%2F`,
    `https://admin.example.com.evil.com/auth/callback?next=%2F`,
    `${admin}.evil.com/auth/callback?next=%2F`,
    `http://admin.example.com/auth/callback?next=%2F`,
  ]) {
    assert.ok(!matches(list, bad), bad);
  }
});
