// Update Requests and Provisional values (GLOSSARY; spec 0149) against the database: an early number is kept apart from
// the Observations, the ordinary asking stays, and only the people who may send a request can.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { provisionalValues } from "./provisional";
import { submitValue } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { cancelUpdateRequest, previewUpdateRequest, sendUpdateRequest, updateProgress } from "./update-requests";

const prompts = async (metricId: number) => (await db().from("prompts").select("update_request_id, answered_at, submitter_id").eq("metric_id", metricId)).data ?? [];

describe("an Update Request", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: string, sara: string, other: string;
  let first: { id: number }, second: { id: number }, sum: { id: number };
  let code: string, sumCode: string;

  beforeAll(async () => {
    w = await workspace("Updates");
    owner = await w.person("owner");
    sara = await w.person("member");
    other = await w.person("member");
    first = await w.metric(owner, { name: "First", period: "month" });
    second = await w.metric(owner, { name: "Second", period: "month" });
    sum = await w.metric(owner, { name: "Added up", period: "month", in_period_aggregation: "sum" });
    code = await w.token(first.id, sara);
    await w.token(second.id, sara);
    sumCode = await w.token(sum.id, sara);
  });
  afterAll(async () => { await w.cleanup(); });

  it("is refused to a person who does not own the Metric and to a Guest", async () => {
    await expect(sendUpdateRequest(w.actor(other, "member"), { metricId: first.id })).rejects.toThrow();
    await expect(previewUpdateRequest(w.actor(owner, "guest"), { metricId: first.id })).rejects.toThrow();
  });

  it("asks the person once a day, and keeps the answer apart from the final numbers", async () => {
    const actor = w.actor(owner, "owner");
    expect((await previewUpdateRequest(actor, { metricId: first.id })).ask).toHaveLength(1);
    const sent = await sendUpdateRequest(actor, { metricId: first.id });
    expect(sent.asked).toBe(1);
    expect(await prompts(first.id)).toMatchObject([{ update_request_id: sent.id, submitter_id: sara }]);
    expect((await updateProgress(actor, { metricId: first.id }))[0]).toMatchObject({ total: 1, in: 0, mine: true });
    await expect(sendUpdateRequest(actor, { metricId: first.id })).rejects.toThrow();

    const r = await submitValue({ source: "web_form", sender: code, text: "40" });
    expect(r).toMatchObject({ ok: true, detail: expect.stringContaining("today's number") });
    expect(await valuesOf(first.id)).toEqual([]);
    expect(await provisionalValues(w.id, [first.id])).toMatchObject([{ value: 40, submitterId: sara }]);
    expect((await prompts(first.id))[0].answered_at).not.toBeNull();
    const { data: request } = await db().from("update_requests").select("told_at").eq("id", sent.id).single();
    expect(request!.told_at).not.toBeNull();
    expect((await previewUpdateRequest(actor, { metricId: first.id })).fresh).toHaveLength(1);
  });

  it("is replaced by the final number", async () => {
    await submitValue({ source: "web_form", sender: code, text: "55" });
    expect(await valuesOf(first.id)).toMatchObject([{ value: 55 }]);
    expect(await provisionalValues(w.id, [first.id])).toEqual([]);
  });

  it("can be cancelled by the person who sent it, and then takes its asks away", async () => {
    const actor = w.actor(owner, "owner");
    const sent = await sendUpdateRequest(actor, { metricId: second.id });
    await expect(cancelUpdateRequest(w.actor(other, "member"), sent.id)).rejects.toThrow();
    await cancelUpdateRequest(actor, sent.id);
    expect(await prompts(second.id)).toEqual([]);
  });

  it("records a number of an add-up Metric as an ordinary one", async () => {
    await sendUpdateRequest(w.actor(owner, "owner"), { metricId: sum.id });
    await submitValue({ source: "web_form", sender: sumCode, text: "3" });
    expect(await valuesOf(sum.id)).toMatchObject([{ value: 3 }]);
    expect(await provisionalValues(w.id, [sum.id])).toEqual([]);
  });
});
