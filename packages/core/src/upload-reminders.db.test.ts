// The Upload Reminder against the database: sent when due and only to the person whose file it is, never when the period
// has a value, off until switched on, stopped by the person's own stop.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { setUploadReminder, sendUploadReminders, uploadReminderNext } from "./upload-reminders";
import { insertRow, opened, rowsOf, workspace } from "./test/db-fixtures";

describe("the Upload Reminder", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let me: string;
  let other: string;
  let metric: number;
  const now = new Date("2027-01-15T12:00:00Z");
  const notices = async () => (await opened("deliveries", w.id, await rowsOf("deliveries", { workspace_id: w.id, kind: "notice" }))) as unknown as { recipient_id: string; subject: string; body: string }[];

  beforeAll(async () => {
    w = await workspace();
    me = await w.person("owner");
    other = await w.person("member");
    metric = (await w.metric(me)).id;
    await w.token(metric, me);
    await w.token(metric, other);
    const source = await insertRow("spreadsheet_sources", { workspace_id: w.id, person_id: me });
    await insertRow("spreadsheet_places", { id: crypto.randomUUID(), source_id: source.id, workspace_id: w.id, metric_id: metric, shape: "single", detail: "{}" });
  });

  it("is off until switched on", async () => {
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(0);
    expect(await notices()).toHaveLength(0);
  });

  it("only the person whose file it is may switch it on", async () => {
    await expect(setUploadReminder(w.actor(other), [metric], true, now)).rejects.toThrow();
    await expect(setUploadReminder(w.actor(me), ["1"], true, now)).rejects.toThrow();
  });

  it("does not count an expired Stand-in Token", async () => {
    const stand = await w.person("member");
    const m = (await w.metric(other)).id;
    await w.token(m, other, { stand_in_id: stand });
    await w.token(m, stand, { stands_in_for: other, expires_at: "2027-01-01" });
    const source = await insertRow("spreadsheet_sources", { workspace_id: w.id, person_id: stand });
    await insertRow("spreadsheet_places", { id: crypto.randomUUID(), source_id: source.id, workspace_id: w.id, metric_id: m, shape: "single", detail: "{}", remind: true });
    await expect(uploadReminderNext(w.actor(stand), [m], now)).rejects.toThrow();
    await expect(setUploadReminder(w.actor(stand), [m], true, now)).rejects.toThrow();
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(0);
    expect(await notices()).toHaveLength(0);
  });

  it("sends nothing at switching on, then once per period, only to them", async () => {
    await setUploadReminder(w.actor(me), [metric], true, now);
    const [next] = await uploadReminderNext(w.actor(me), [metric], now);
    expect(next).toMatchObject({ day: "2027-02-01", period: "2027-01-01", on: true, way: "email" });
    expect(await sendUploadReminders(w.id, "2027-01-18")).toBe(0);
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(1);
    expect(await sendUploadReminders(w.id, "2027-02-02")).toBe(0);
    const sent = await notices();
    expect(sent.map((d) => d.recipient_id)).toEqual([me]);
    expect(sent[0].subject).toBe("Upload your new file");
    expect(sent[0].body).toContain("/upload");
  });

  it("sends nothing when the period has a value", async () => {
    await insertRow("observations", { workspace_id: w.id, metric_id: metric, period_start: "2027-02-01", value: 1, source: "web_form" });
    expect(await sendUploadReminders(w.id, "2027-03-01")).toBe(0);
  });

  it("sends nothing to someone who stopped the way, or who switched it off", async () => {
    await db().from("email_opt_outs").insert({ workspace_id: w.id, person_id: me });
    expect(await sendUploadReminders(w.id, "2027-04-01")).toBe(0);
    await db().from("email_opt_outs").delete().eq("workspace_id", w.id).eq("person_id", me);
    await setUploadReminder(w.actor(me), [metric], false, now);
    expect(await sendUploadReminders(w.id, "2027-04-01")).toBe(0);
    expect(await notices()).toHaveLength(1);
  });
});
