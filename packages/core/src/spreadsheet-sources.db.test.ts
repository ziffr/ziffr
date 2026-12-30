// Spreadsheet Sources against the database (spec 0147): whose they are, which Metrics they reach, what is recorded,
// what the key opens and what is told.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { revokeKeysForGuestChange } from "./access-keys";
import { db } from "./db";
import type { sendMail } from "./mail";
import type { Place } from "./spreadsheet-source";
import {
  admitSpreadsheetUpload, SPREADSHEET_UPLOADS_AN_HOUR, SPREADSHEET_UPLOADS_AN_HOUR_PER_PERSON,
  createSpreadsheetKey, createSpreadsheetSource, deleteSpreadsheetSource, getSpreadsheetSource, listSpreadsheetMetrics,
  listSpreadsheetSources, recordSpreadsheetValues, removeSpreadsheetPlace, renameSpreadsheetSource, revokeSpreadsheetKey,
  saveSpreadsheetName, saveSpreadsheetPlace, spreadsheetPorts, spreadsheetReadingContext,
} from "./spreadsheet-sources";
import { spreadsheetWorkflow } from "./spreadsheet-workflow";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

let t: Awaited<ReturnType<typeof workspace>>;
let owner = "", ben = "", guest = "";
let sales: { id: number }, secret: { id: number }, sums: { id: number }, one: { id: number };
let sourceId = 0;

const place = (metricId: number, shape: Place["shape"] = "across"): Place => ({
  metricId, shape, anchors: ["Plan", "Revenue"],
  settings: { scale: 1000, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" }, numberStyle: "de" },
});
const mails: { to: string; text: string }[] = [];
const send = (async (mail: { to: string; text: string }) => { mails.push(mail); }) as unknown as typeof sendMail;
const ports = () => spreadsheetPorts({ send, log: () => {} });
const me = () => t.actor(ben, "member");
const values = async (metricId: number) => (await db().from("observations").select("period_start").eq("metric_id", metricId).order("period_start")).data!.map((r) => r.period_start as string);

// Sealing is on, so that the test shows what is stored.
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 61).toString("base64");
  t = await workspace("Spreadsheet Sources");
  owner = await t.person("owner");
  ben = await t.person("member", { email: "ben@spreadsheet.test" });
  guest = await t.person("guest");
  sales = await t.metric(owner, { name: "Sales" });
  secret = await t.metric(owner, { name: "Salaries" });
  sums = await t.metric(owner, { name: "Visits", submission_rule: "add" });
  one = await t.metric(owner, { name: "Headcount" });
  for (const m of [sales, sums, one]) {
    await t.token(m.id, ben);
    await t.share(m.id, ben);
  }
});
afterAll(async () => {
  forgetWorkspaceKey(t.id);
  await t.cleanup();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});

describe("Spreadsheet Sources", () => {
  it("lists only the Metrics the person may submit", async () => {
    expect((await listSpreadsheetMetrics(me())).map((m) => m.name).sort()).toEqual(["Headcount", "Sales", "Visits"]);
    await expect(listSpreadsheetMetrics({ ...me(), viaKey: true } as never)).rejects.toThrow();
  });

  it("keeps a Source to its person", async () => {
    sourceId = (await createSpreadsheetSource(me(), " Monthly  plan ")).id;
    await renameSpreadsheetSource(me(), sourceId, "Plan 2026");
    expect((await listSpreadsheetSources(me()))[0]).toMatchObject({ name: "Plan 2026", places: 0, hasKey: false });
    const boss = t.actor(owner, "owner");
    expect(await listSpreadsheetSources(boss)).toEqual([]);
    for (const attempt of [
      () => getSpreadsheetSource(boss, sourceId), () => renameSpreadsheetSource(boss, sourceId, "x"),
      () => saveSpreadsheetPlace(boss, sourceId, place(sales.id)), () => removeSpreadsheetPlace(boss, sourceId, sales.id),
      () => saveSpreadsheetName(boss, sourceId, { name: "Rev", metricId: sales.id }), () => spreadsheetReadingContext(boss, sourceId),
      () => recordSpreadsheetValues(boss, sourceId, { values: [] }), () => createSpreadsheetKey(boss, sourceId),
      () => revokeSpreadsheetKey(boss, sourceId), () => deleteSpreadsheetSource(boss, sourceId),
    ]) await expect(attempt()).rejects.toThrow("This Spreadsheet Source was not found.");
  });

  it("saves places and names only for Metrics the person may submit, sealed", async () => {
    await expect(saveSpreadsheetPlace(me(), sourceId, place(secret.id))).rejects.toThrow("You cannot send values");
    await expect(saveSpreadsheetName(me(), sourceId, { name: "Pay", metricId: secret.id })).rejects.toThrow("You cannot send values");
    await expect(saveSpreadsheetPlace(me(), sourceId, { ...place(sales.id), settings: { ...place(sales.id).settings, scale: 7 as never } })).rejects.toThrow("could not be saved");
    await saveSpreadsheetPlace(me(), sourceId, place(sales.id));
    await saveSpreadsheetPlace(me(), sourceId, place(sales.id));
    await saveSpreadsheetPlace(me(), sourceId, place(sums.id));
    await saveSpreadsheetPlace(me(), sourceId, place(one.id, "single"));
    await saveSpreadsheetName(me(), sourceId, { name: "Revenue", metricId: sums.id });
    await saveSpreadsheetName(me(), sourceId, { name: "revenue", metricId: sales.id });
    const got = await getSpreadsheetSource(me(), sourceId);
    expect(got.places).toHaveLength(3);
    expect(got.places.find((p) => p.metricId === sales.id)).toEqual(place(sales.id));
    expect(got.names).toEqual([{ name: "revenue", metricId: sales.id }]);
    const raw = (await db().from("spreadsheet_places").select("detail").eq("source_id", sourceId)).data!;
    expect(JSON.stringify(raw)).not.toContain("Revenue");
    for (const table of ["spreadsheet_sources", "spreadsheet_names"] as const) {
      const stored = (await db().from(table).select("name").eq("workspace_id", t.id)).data!;
      expect(JSON.stringify(stored)).not.toMatch(/Plan 2026|revenue/);
    }
  });

  it("records like a typed value, never adds up, and never reaches another Metric", async () => {
    const send1 = (metricId: number, value: number, period = "2026-05-01") => ({ metricId, period, value });
    const first = await recordSpreadsheetValues(me(), sourceId, { values: [send1(sales.id, 10), send1(sums.id, 3), send1(one.id, 7), send1(secret.id, 1)] });
    expect(first).toMatchObject({ ok: true, recorded: 3 });
    expect(await values(secret.id)).toEqual([]);
    const again = await recordSpreadsheetValues(me(), sourceId, { values: [send1(sales.id, 10), send1(sums.id, 4), send1(sales.id, 1, "2026-05-02")] });
    expect(again.ok && again.results.map((r) => r.outcome)).toEqual(["unchanged", "adds_up", "wrong_period"]);
    expect(await values(sums.id)).toEqual(["2026-05-01"]);
    const context = await spreadsheetReadingContext(me(), sourceId);
    expect(context.previous).toContainEqual({ metricId: sales.id, period: "2026-05-01", value: 10 });
    expect(context.confirmed).toEqual([{ metricId: one.id, period: "2026-05-01" }]);
  });

  it("opens the automatic way with its key only, and tells what was held once", async () => {
    await expect(createSpreadsheetKey(t.actor(guest, "guest"), sourceId)).rejects.toThrow();
    const { secret: key } = await createSpreadsheetKey(me(), sourceId);
    const stored = (await db().from("spreadsheet_keys").select("secret_hash, prefix").eq("source_id", sourceId)).data!;
    expect(JSON.stringify(stored)).not.toContain(key);
    expect(await ports().sourceForKey(`${key.slice(0, -1)}${key.endsWith("a") ? "b" : "a"}`)).toBeNull();
    await expect(ports().record(sourceId, [])).rejects.toThrow();
    const p = ports();
    expect((await p.sourceForKey(key))?.source.places).toHaveLength(3);
    await p.record(sourceId, [{ metricId: sales.id, period: "2026-06-01", value: 12 }, { metricId: secret.id, period: "2026-06-01", value: 1 }]);
    expect(await values(sales.id)).toEqual(["2026-05-01", "2026-06-01"]);
    expect(await values(secret.id)).toEqual([]);
    const held = [
      { metricId: sales.id, period: "2026-07-01", reason: "broken" as const, message: "cell B7 of the file" },
      { metricId: secret.id, period: null, reason: "not_found" as const, message: "x" },
    ];
    await p.report(sourceId, held);
    await p.report(sourceId, held);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("ben@spreadsheet.test");
    expect(mails[0].text).toContain("the file shows an error there");
    expect(mails[0].text).not.toContain("B7");
    expect(mails[0].text).not.toContain("Salaries");
    await revokeSpreadsheetKey(me(), sourceId);
    expect(await ports().sourceForKey(key)).toBeNull();
  });

  it("counts uploads per key and hour, and puts a new key into the download", async () => {
    const link = "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQ";
    const { secret: before } = await createSpreadsheetKey(me(), sourceId);
    // A wrong link makes nothing: the key in use stays.
    await expect(spreadsheetWorkflow(me(), sourceId, "google-drive", "https://evil.example/x", "https://ziffr.example")).rejects.toThrow("folder");
    expect(await admitSpreadsheetUpload(before)).toBe("ok");
    await expect(spreadsheetWorkflow(t.actor(owner, "owner"), sourceId, "google-drive", link, "https://ziffr.example")).rejects.toThrow();
    const { workflow } = await spreadsheetWorkflow(me(), sourceId, "google-drive", link, "https://ziffr.example");
    expect(await admitSpreadsheetUpload(before)).toBe("wrong_key");
    const key = /Bearer (zs_[A-Za-z0-9_-]+)/.exec(workflow)![1];
    for (let i = 0; i < SPREADSHEET_UPLOADS_AN_HOUR; i++) expect(await admitSpreadsheetUpload(key)).toBe("ok");
    expect(await admitSpreadsheetUpload(key)).toBe("limited");
    await revokeSpreadsheetKey(me(), sourceId);
    expect(await admitSpreadsheetUpload(key)).toBe("wrong_key");
    // The person's hour counts every key they had, so a new key does not start it again.
    const { secret: next } = await createSpreadsheetKey(me(), sourceId);
    expect(await admitSpreadsheetUpload(next)).toBe("ok");
    const full = { spreadsheet_window_started_at: new Date().toISOString(), spreadsheet_window_calls: SPREADSHEET_UPLOADS_AN_HOUR_PER_PERSON };
    await db().from("profiles").update(full).eq("id", ben);
    expect(await admitSpreadsheetUpload(next)).toBe("limited");
    await db().from("profiles").update({ spreadsheet_window_calls: 0 }).eq("id", ben);
  }, 60_000);

  it("ends the key for good when the person's Guest role changes, and counts its tables as sealed", async () => {
    const { secret: key } = await createSpreadsheetKey(me(), sourceId);
    await revokeKeysForGuestChange(t.actor(owner, "owner"), ben);
    expect(await ports().sourceForKey(key)).toBeNull();
    const counted = (await db().rpc("seal_counts", { p_workspace: t.id, p_current: 1 })).data as { table_name: string; total: number; plain: number }[];
    for (const table of ["spreadsheet_sources", "spreadsheet_places", "spreadsheet_names"]) {
      const rows = counted.filter((r) => r.table_name === table);
      expect(rows).toHaveLength(1);
      expect(rows[0].plain).toBe(0);
    }
  });

  it("counts a person's uploads on, when a Source with its calls is deleted", async () => {
    const count = async (id: number) => {
      const { secret } = await createSpreadsheetKey(me(), id);
      const prefix = secret.split("_")[1];
      return (await db().rpc("count_spreadsheet_call", { p_prefix: prefix, p_limit: 100, p_person_limit: 2 })).data as boolean;
    };
    await db().from("profiles").update({ spreadsheet_window_calls: 0, spreadsheet_window_started_at: null }).eq("id", ben);
    for (const within of [true, true, false]) {
      const { id } = await createSpreadsheetSource(me(), "Short lived");
      expect(await count(id)).toBe(within);
      await deleteSpreadsheetSource(me(), id);
    }
  });

  it("forgets what the person may no longer submit, and ends the key of someone who left", async () => {
    const { secret: key } = await createSpreadsheetKey(me(), sourceId);
    await db().from("tokens").delete().eq("metric_id", sales.id).eq("submitter_id", ben);
    const got = await getSpreadsheetSource(me(), sourceId);
    expect(got.places.map((p) => p.metricId)).not.toContain(sales.id);
    expect(got.names).toEqual([]);
    const sent = await recordSpreadsheetValues(me(), sourceId, { values: [{ metricId: sales.id, period: "2026-08-01", value: 5 }] });
    expect(sent.ok && sent.results[0].outcome).toBe("not_allowed");
    await removeSpreadsheetPlace(me(), sourceId, one.id);
    expect((await spreadsheetReadingContext(me(), sourceId)).confirmed).toEqual([]);
    await t.dropMember(ben);
    expect(await ports().sourceForKey(key)).toBeNull();
    expect((await db().from("spreadsheet_sources").select("id").eq("id", sourceId)).data).toEqual([]);
  });
});
