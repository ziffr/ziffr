// Expected By and the Late Notice (GLOSSARY) against the database.
import { describe, expect, it, vi } from "vitest";
import { expectedNumbers, expectedSetting, expectedWords, sendLateFeedNotices, setExpectedDays, setLateTell } from "./expected-feeds";
import { removeMember } from "./handover";
import { archivedMetricHolds } from "./internal/delivery-send";
import { insertRow, rowsOf, workspace } from "./test/db-fixtures";

const NOW = new Date("2027-01-06T09:00:00Z");
const DAY = "2027-01-06";

/** A Metric (monthly unless told otherwise) with a Feed added well before the periods looked at. */
async function fed(over: Record<string, unknown> = {}) {
  const w = await workspace();
  const owner = await w.person("owner");
  const other = await w.person("member");
  const metric = await w.metric(owner, over);
  const feed = `feed-${crypto.randomUUID()}`;
  await insertRow("profiles", { id: feed, name: "CRM", role: "Feed", color: "#000" });
  await insertRow("feeds", { workspace_id: w.id, person_id: feed, name: "CRM", created_by: owner });
  await w.token(metric.id, feed, { created_at: "2026-10-01T00:00:00Z" });
  return { w, owner: await w.actor(owner), other: await w.actor(other), metric };
}

const queued = (ws: string) => rowsOf("deliveries", { workspace_id: ws });

describe("expected numbers", () => {
  it("lists late, arrived and coming periods only to who sees the Metric", async () => {
    const { w, owner, other, metric } = await fed();
    await insertRow("observations", { workspace_id: w.id, metric_id: metric.id, period_start: "2026-11-01", value: 4, submitter_id: owner.personId, source: "api", created_at: "2026-12-02T10:00:00Z" });
    const list = await expectedNumbers(owner, NOW);
    const by = Object.fromEntries(list.map((n) => [n.period, expectedWords(n)]));
    expect(by["2027-01-01"]).toBe("expected by 3 February");
    expect(by["2026-12-01"]).toBe("3 days late · check the feed");
    expect(by["2026-11-01"]).toBe("arrived 2 December");
    expect(list[0].feedPath).toBe("/connectors/coming-in/feeds");
    expect(await expectedNumbers(other, NOW)).toEqual([]);
    await expect(expectedSetting(other, metric.id)).rejects.toThrow();
    await expect(setLateTell(other, metric.id, true, NOW)).rejects.toThrow();
  });

  it("lets only who may edit the Metric change the days", async () => {
    const { owner, other, metric } = await fed();
    await expect(setExpectedDays(other, metric.id, 10)).rejects.toThrow();
    await expect(setExpectedDays(owner, metric.id, 91)).rejects.toThrow();
    await setExpectedDays(owner, metric.id, 10);
    expect(await expectedSetting(owner, metric.id)).toEqual({ days: 10, tell: false });
    expect((await expectedNumbers(owner, NOW)).find((n) => n.period === "2026-12-01")?.day).toBe("2027-01-10");
  });

  it("mails once per period, not for what was late at switching on", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://localhost:2525");
    const { w, owner, metric } = await fed();
    expect(await sendLateFeedNotices(w.id, DAY)).toBe(0);
    await setLateTell(owner, metric.id, true, NOW);
    expect(await sendLateFeedNotices(w.id, DAY)).toBe(0);
    // January is late from 4 February on.
    expect(await sendLateFeedNotices(w.id, "2027-02-04")).toBe(1);
    expect(await sendLateFeedNotices(w.id, "2027-02-05")).toBe(0);
    expect(await queued(w.id)).toHaveLength(1);
    await setLateTell(owner, metric.id, false, NOW);
    expect(await sendLateFeedNotices(w.id, "2027-03-05")).toBe(0);
  });

  it("is late for a daily and a weekly Metric, whatever the days are", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://localhost:2525");
    for (const [period, days, first, next] of [["day", 3, "2027-01-02", "2027-01-07"], ["week", 21, "2026-12-07", "2027-01-11"]] as const) {
      const { w, owner, metric } = await fed({ period });
      await setExpectedDays(owner, metric.id, days);
      const late = (await expectedNumbers(owner, NOW)).filter((n) => !n.arrived && n.day < DAY);
      expect(late).toHaveLength(3);
      expect(late[0].period).toBe(first);
      await setLateTell(owner, metric.id, true, NOW);
      expect(await sendLateFeedNotices(w.id, next)).toBe(1);
    }
  });

  it("waits while the person is away and tells the next day", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://localhost:2525");
    const { w, owner, metric } = await fed({ period: "day" });
    await setExpectedDays(owner, metric.id, 2);
    await setLateTell(owner, metric.id, true, NOW);
    await insertRow("away", { user_id: owner.personId, starts: "2027-01-07", ends: "2027-01-07", set_by: owner.personId });
    expect(await sendLateFeedNotices(w.id, "2027-01-07")).toBe(0);
    expect(await sendLateFeedNotices(w.id, "2027-01-08")).toBe(1);
  });

  it("counts a running total as arrived once its period ended", async () => {
    const { w, owner, metric } = await fed();
    for (const [period, at] of [["2026-12-01", "2026-12-20T10:00:00Z"], ["2027-01-01", "2027-01-05T10:00:00Z"]]) {
      await insertRow("observations", { workspace_id: w.id, metric_id: metric.id, period_start: period, value: 4, submitter_id: owner.personId, source: "api", created_at: at });
      await insertRow("period_states", { workspace_id: w.id, metric_id: metric.id, period_start: period, state: "submitted", so_far: true });
    }
    const by = Object.fromEntries((await expectedNumbers(owner, NOW)).map((n) => [n.period, n.arrived]));
    expect(by["2026-12-01"]).toBe("2026-12-20");
    expect(by["2027-01-01"]).toBeNull();
  });

  it("holds a queued late mail once it is switched off or the number came", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://localhost:2525");
    const { w, owner, metric } = await fed();
    await setLateTell(owner, metric.id, true, NOW);
    expect(await sendLateFeedNotices(w.id, "2027-02-04")).toBe(1);
    const [mail] = (await queued(w.id)) as unknown as Parameters<typeof archivedMetricHolds>[0][];
    expect(await archivedMetricHolds(mail)).toBeNull();
    await insertRow("observations", { workspace_id: w.id, metric_id: metric.id, period_start: "2027-01-01", value: 4, submitter_id: owner.personId, source: "api" });
    expect(await archivedMetricHolds(mail)).toBe("Not sent.");
    const again = await fed();
    await setLateTell(again.owner, again.metric.id, true, NOW);
    expect(await sendLateFeedNotices(again.w.id, "2027-02-04")).toBe(1);
    const [second] = (await queued(again.w.id)) as unknown as Parameters<typeof archivedMetricHolds>[0][];
    await setLateTell(again.owner, again.metric.id, false, NOW);
    expect(await archivedMetricHolds(second)).toBe("Not sent.");
  });

  it("forgets the choice of a removed member", async () => {
    const { w, owner } = await fed();
    const admin = await w.person("admin");
    const leaver = await w.person("member");
    const metric = await w.metric(leaver);
    await insertRow("feed_late_tells", { workspace_id: w.id, metric_id: metric.id, person_id: leaver });
    await removeMember(owner, leaver, admin);
    expect(await rowsOf("feed_late_tells", { workspace_id: w.id })).toEqual([]);
  });
});
