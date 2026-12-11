// Run with `node --test docker/showcase-only.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { showcaseOnlyOn, showcaseOnlyProblem } from "./showcase-only.mjs";

const ON = { ZIFFR_SHOWCASE_ONLY: "1" };

test("is on only for 1, true or yes", () => {
  for (const v of ["1", "true", "YES", " yes "]) assert.equal(showcaseOnlyOn({ ZIFFR_SHOWCASE_ONLY: v }), true);
  for (const v of [undefined, "", "0", "false", "on"]) assert.equal(showcaseOnlyOn({ ZIFFR_SHOWCASE_ONLY: v }), false);
});
test("accepts plain settings, and anything at all when it is off", () => {
  assert.equal(showcaseOnlyProblem(ON), null);
  assert.equal(showcaseOnlyProblem({ ZIFFR_SMTP_URL: "smtps://a:b@mail.example.com:465", SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET: "x", ZIFFR_USAGE_KEY: "k" }), null);
});
test("refuses a mail server, a provider and the Usage Feed's keys", () => {
  assert.match(showcaseOnlyProblem({ ...ON, ZIFFR_SMTP_URL: "smtps://a:b@mail.example.com:465" }), /ZIFFR_SMTP_URL/);
  assert.match(showcaseOnlyProblem({ ...ON, SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID: "id" }), /SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID/);
  assert.match(showcaseOnlyProblem({ ...ON, SUPABASE_AUTH_EXTERNAL_AZURE_URL: "https://x" }), /SUPABASE_AUTH_EXTERNAL_AZURE_URL/);
  assert.match(showcaseOnlyProblem({ ...ON, ZIFFR_USAGE_FEED_KEY: "k" }), /Usage Feed/);
  assert.equal(showcaseOnlyProblem({ ...ON, ZIFFR_SMTP_URL: "  ", SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET: "" }), null);
});
