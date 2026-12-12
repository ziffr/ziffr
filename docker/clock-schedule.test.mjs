// Tests for the clock's demo schedule and for the settings init gives it. Run with `node --test docker/clock-schedule.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { demoChangesOn, demoResetDue, demoSettingsForClock } from "./clock-schedule.mjs";

const at = (hhmm) => new Date(`2026-11-24T${hhmm}:00Z`);
const both = { ZIFFR_DEMO_ONLY: "1", ZIFFR_DEMO_CHANGES: "1" };

test("init hands the clock both demo settings, and only when they are on", () => {
  assert.deepEqual(demoSettingsForClock(both), both);
  assert.deepEqual(demoSettingsForClock({ ZIFFR_DEMO_ONLY: "1" }), { ZIFFR_DEMO_ONLY: "1" });
  assert.deepEqual(demoSettingsForClock({ ZIFFR_DEMO_CHANGES: "0", ZIFFR_DEMO_ONLY: "true", ZIFFR_SECRETS_KEY: "x" }), {});
});

test("what init writes is enough for the clock to call every 15 minutes", () => {
  assert.equal(demoChangesOn(demoSettingsForClock(both)), true);
  assert.equal(demoChangesOn(demoSettingsForClock({ ZIFFR_DEMO_CHANGES: "1" })), false);
  assert.equal(demoResetDue(at("10:25"), demoSettingsForClock(both)), true);
});

test("with visitors' changes the reset is called at 10, 25, 40 and 55 past", () => {
  const due = [];
  for (let m = 0; m < 60; m++) if (demoResetDue(at(`10:${String(m).padStart(2, "0")}`), both)) due.push(m);
  assert.deepEqual(due, [10, 25, 40, 55]);
});

test("without them it is called once a night at 03:30 UTC", () => {
  assert.equal(demoResetDue(at("03:30"), {}), true);
  assert.equal(demoResetDue(at("10:25"), {}), false);
  assert.equal(demoResetDue(at("03:31"), { ZIFFR_DEMO_ONLY: "1" }), false);
});

test("ZIFFR_DEMO_RESET=0 turns it off", () => {
  assert.equal(demoResetDue(at("03:30"), { ZIFFR_DEMO_RESET: "0" }), false);
  assert.equal(demoResetDue(at("10:25"), { ...both, ZIFFR_DEMO_RESET: "0" }), false);
});

test("the Showcase job is called again in a turn only while it did a step, and at most four times", async () => {
  const { SHOWCASE_STEPS_PER_TURN, showcaseTurnGoesOn } = await import("./clock-schedule.mjs");
  assert.equal(SHOWCASE_STEPS_PER_TURN, 4);
  assert.equal(showcaseTurnGoesOn({ ran: true }, 1), true);
  assert.equal(showcaseTurnGoesOn({ ran: true }, 4), false);
  assert.equal(showcaseTurnGoesOn({ ran: false }, 1), false);
  assert.equal(showcaseTurnGoesOn(null, 0), false);
});

test("the clock calls the Showcase job every turn, quietly while idle or off", () => {
  const clock = readFileSync(new URL("./clock.mjs", import.meta.url), "utf8");
  assert.match(clock, /call\("showcase", true, true\)/);
  assert.match(clock, /showcaseTurnGoesOn/);
});

test("the clock calls every job the app has, or says here why not", () => {
  // feedback: hosted Ziffr only, not part of a Compose Installation. telegram-poll: only for the optional polling mode. showcase-admin: called by hand by docker/showcase-admin.mjs.
  const elsewhere = ["feedback", "telegram-poll", "showcase-admin"];
  const clock = readFileSync(new URL("./clock.mjs", import.meta.url), "utf8");
  const jobs = readdirSync(new URL("../apps/web/src/app/api/jobs/", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory());
  assert.deepEqual(jobs.map((d) => d.name).filter((j) => !elsewhere.includes(j) && !clock.includes(`call("${j}"`)), []);
});
