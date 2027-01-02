// The Upload Reminder against the database: sent when due and only to the person whose file it is, never when the period
// has a value, off until switched on, stopped by the person's own stop.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import * as deliveries from "./deliveries";
import { sendDelivery, type OutgoingMail } from "./mail";
import { setUploadReminder, sendUploadReminders, uploadReminderNext } from "./upload-reminders";
import { insertRow, opened, rowsOf, workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) vi.stubEnv(k, v); });
afterAll(() => vi.unstubAllEnvs());

type Row = { id: number; recipient_id: string; kind: string; subject: string; body: string; mail_state: string; last_error: string | null };
const reminders = async (ws: string) => (await opened("deliveries", ws, await rowsOf("deliveries", { workspace_id: ws, kind: "reminder" }))) as unknown as Row[];
const out: OutgoingMail[] = [];
const transport = async (mail: OutgoingMail) => (out.push(mail), { messageId: crypto.randomUUID() });

describe("the Upload Reminder", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let me: string;
  let other: string;
  let metric: number;
  const now = new Date("2027-01-15T12:00:00Z");
  const notices = () => reminders(w.id);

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

describe("the Upload Reminder's message", () => {
  const now = new Date("2027-01-15T12:00:00Z");
  /** A Workspace where `who` has their own spreadsheet for these many Metrics, reminder on. */
  async function filled(count: number) {
    const w = await workspace();
    const owner = await w.person("owner");
    const who = await w.person("member", { email: `who-${crypto.randomUUID().slice(0, 8)}@example.test` });
    const source = await insertRow("spreadsheet_sources", { workspace_id: w.id, person_id: who });
    const ids: number[] = [];
    for (let i = 0; i < count; i++) {
      const m = await w.metric(owner);
      await w.token(m.id, who);
      await insertRow("spreadsheet_places", { id: crypto.randomUUID(), source_id: source.id, workspace_id: w.id, metric_id: m.id, shape: "single", detail: "{}" });
      ids.push(m.id);
    }
    await setUploadReminder(w.actor(who), ids, true, now);
    return { w, who, ids, source: Number(source.id) };
  }
  const period = async (ws: string) => (await rowsOf("spreadsheet_places", { workspace_id: ws })).map((p) => p.reminded_period);

  it("names five Metrics and links to their Source", async () => {
    const { w, source } = await filled(7);
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(1);
    const [sent] = await reminders(w.id);
    expect(sent.body).toContain("and 2 more");
    expect(sent.body).toContain(`/sources/spreadsheet/${source}`);
    expect(sent.body).not.toContain("/upload");
  });

  it("carries an unsubscribe link by email and no reply address", async () => {
    const { w } = await filled(1);
    await sendUploadReminders(w.id, "2027-02-01");
    const [row] = await reminders(w.id);
    expect(await sendDelivery(row.id, transport)).toBe("sent");
    const mail = out.at(-1)!;
    expect(mail.unsubscribe).toContain("/api/unsubscribe/");
    expect(mail.replyTo).toBeUndefined();
  });

  it("is held back at send time from someone who stopped, or lost sight of the Metric", async () => {
    const stopped = await filled(1);
    await sendUploadReminders(stopped.w.id, "2027-02-01");
    await db().from("email_opt_outs").insert({ workspace_id: stopped.w.id, person_id: stopped.who });
    const [first] = await reminders(stopped.w.id);
    expect(await sendDelivery(first.id, transport)).not.toBe("sent");

    const blind = await filled(1);
    await sendUploadReminders(blind.w.id, "2027-02-01");
    await db().from("tokens").delete().eq("workspace_id", blind.w.id);
    await db().from("shares").delete().eq("workspace_id", blind.w.id);
    const [second] = await reminders(blind.w.id);
    expect(await sendDelivery(second.id, transport)).not.toBe("sent");
    expect((await reminders(blind.w.id))[0].last_error).toBe("Not sent.");
  });

  it("gives the period back when the message could not be made", async () => {
    const { w } = await filled(1);
    const before = await period(w.id);
    const failing = vi.spyOn(deliveries, "deliverUploadReminder").mockRejectedValue(new Error("made to fail"));
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(0);
    expect(await period(w.id)).toEqual(before);
    failing.mockRestore();
    expect(await sendUploadReminders(w.id, "2027-02-01")).toBe(1);
  });
});
