// The by-hand Airtable run of spec 0110 section 6 (GLOSSARY: Feed, Period Figure). Not part of CI: it writes to a real
// Airtable test table and reads the figure back from a real Ziffr, while a person runs the n8n workflow between the steps.
//
// Needs: docs/automations/airtable-feed.json imported in n8n with the change path switched on, a Feed that updates as
// State, and a monthly Sum Metric the Feed submits to, with its Unusual Value check off. The table has the fields
// `metric`, `value` and `period`, and no other row for that Metric and month.
//
//   AIRTABLE_TOKEN (data.records:read and :write), AIRTABLE_BASE, AIRTABLE_TABLE,
//   ZIFFR_URL, ZIFFR_KEY (an Access Key with metrics:read), ZIFFR_METRIC (its slug)
//   node scripts/airtable-real-run.mjs
import { createInterface } from "node:readline/promises";

const NAMES = ["AIRTABLE_TOKEN", "AIRTABLE_BASE", "AIRTABLE_TABLE", "ZIFFR_URL", "ZIFFR_KEY", "ZIFFR_METRIC"];
const missing = NAMES.filter((n) => !process.env[n]);
if (missing.length) {
  console.error(`Set ${missing.join(", ")} first. See the comment at the top of this script.`);
  process.exit(2);
}
const { AIRTABLE_TOKEN, AIRTABLE_BASE, AIRTABLE_TABLE, ZIFFR_URL, ZIFFR_KEY, ZIFFR_METRIC } = process.env;
const period = `${new Date().toISOString().slice(0, 7)}-01`;
const table = `https://api.airtable.com/v0/${encodeURIComponent(AIRTABLE_BASE)}/${encodeURIComponent(AIRTABLE_TABLE)}`;
const ask = createInterface({ input: process.stdin, output: process.stdout });
const results = [];

async function call(url, token, init = {}) {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${url.split("?")[0]} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}
const figure = async () => {
  const url = `${ZIFFR_URL.replace(/\/$/, "")}/api/v1/metrics/${encodeURIComponent(ZIFFR_METRIC)}/observations?from=${period}&to=${period}`;
  const found = (await call(url, ZIFFR_KEY)).items.find((o) => o.period === period);
  return found ? Number(found.value) : null;
};
const person = (todo) => ask.question(`\n  ${todo}\n  Press Enter when done. `);
async function check(step, expected) {
  const got = await figure();
  results.push({ step, expected, got, ok: got === expected });
  console.log(`  ${got === expected ? "ok" : "FAILED"}: the figure is ${got}, expected ${expected}`);
}

const made = await call(table, AIRTABLE_TOKEN, { method: "POST", body: JSON.stringify({ records: [{ fields: { metric: ZIFFR_METRIC, value: 10, period } }] }) });
const row = made.records[0].id;
const set = (value) => call(`${table}/${row}`, AIRTABLE_TOKEN, { method: "PATCH", body: JSON.stringify({ fields: { value } }) });
try {
  await person("1. An edit: wait for the workflow to run after the ping (or press Execute workflow).");
  await check("first row", 10);
  await set(25);
  await person("2. The row was changed to 25. Wait for the ping to run the workflow, without pressing anything.");
  await check("an edit", 25);
  for (const v of [30, 31, 32, 33, 34]) await set(v);
  await person("3. Five edits in a row. Wait until n8n shows no run in progress.");
  await check("rapid edits", 34);
  await person("4. Replay from the cursor: now switch the workflow OFF.");
  await set(40);
  await person("Switch the workflow ON again. (The next change makes it read from the stored cursor, including the missed one.)");
  await set(41);
  await person("Wait for the run.");
  await check("replay from the cursor", 41);
  await person("5. Press Execute workflow on the daily read TWICE, changing nothing. The Feed's last call should say unchanged both times.");
  await check("daily read twice", 41);
  const unchanged = await ask.question("  Did the Feed page say unchanged for both calls? (y/n) ");
  results.push({ step: "both calls unchanged", expected: "y", got: unchanged.trim(), ok: unchanged.trim().toLowerCase() === "y" });
  await set(5);
  await person("6. The row of the Sum Metric was changed from 41 to 5. Wait for the run.");
  await check("changed row in a Sum Metric (not added on)", 5);
} finally {
  await call(`${table}/${row}`, AIRTABLE_TOKEN, { method: "DELETE" }).catch((e) => console.error(`Delete the test row by hand: ${e.message}`));
  ask.close();
  console.log(`\n${period}, ${new Date().toISOString()}`);
  console.table(results);
  process.exitCode = results.length && results.every((r) => r.ok) ? 0 : 1;
}
