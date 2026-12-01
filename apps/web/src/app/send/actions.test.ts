// "Send a value" and a Kept Message with the same words (spec 0077, "Capture"; GLOSSARY: Kept Message): no value of a
// partly sent message is recorded a second time. The core is stood in for; its own rules are tested against the database.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createOffered, sendQuickValue } from "./actions";

const core = vi.hoisted(() => ({ captureValue: vi.fn(), finishKeptMessage: vi.fn(), listKeptMessages: vi.fn(), acceptMetricOffer: vi.fn() }));
const actor = { workspaceId: 1, personId: "p" };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => actor }));
vi.mock("@/lib/action-result", () => ({ attempt: async (run: () => Promise<unknown>) => run().catch((e: Error) => ({ error: e.message })) }));
vi.mock("@ziffr/core/capture", () => ({ captureValue: core.captureValue }));
vi.mock("@ziffr/core/kept-message-finish", () => ({ finishKeptMessage: core.finishKeptMessage }));
vi.mock("@ziffr/core/kept-messages", () => ({ discardKeptMessage: vi.fn(), listKeptMessages: core.listKeptMessages }));
vi.mock("@ziffr/core/quick-add-home", () => ({ quickAnswers: async () => [], quickPickFrom: (raw: unknown) => raw ?? undefined }));
vi.mock("@ziffr/core/metric-offer", () => ({ acceptMetricOffer: core.acceptMetricOffer, NO_LONGER_OFFERED: "no longer offered" }));
vi.mock("@ziffr/core/remembered-choices", () => ({ removeRememberedChoice: vi.fn() }));

const message = "Calories 1233, Steps 4000";
const pick = { part: 1, metric: "steps" };
const kept = (done: number[]) => [{ id: "k", message, done }];

describe("sendQuickValue", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    core.captureValue.mockResolvedValue({ parts: [] });
    core.finishKeptMessage.mockResolvedValue({ parts: [] });
  });

  it("finishes the Kept Message when a choice is made for its words", async () => {
    core.listKeptMessages.mockResolvedValue(kept([0]));
    expect(await sendQuickValue(message, pick)).toEqual({ answers: [], keptId: "k" });
    expect(core.finishKeptMessage).toHaveBeenCalledWith(actor, "k", { source: "web_form", pick });
    expect(core.captureValue).not.toHaveBeenCalled();
  });

  it("refuses the whole of a partly sent message", async () => {
    core.listKeptMessages.mockResolvedValue(kept([0]));
    expect(await sendQuickValue(message)).toEqual({ error: expect.stringContaining("Write only the rest") });
    expect(core.finishKeptMessage).not.toHaveBeenCalled();
    expect(core.captureValue).not.toHaveBeenCalled();
  });

  it("captures words that are kept with nothing sent, or not kept at all", async () => {
    core.listKeptMessages.mockResolvedValue(kept([]));
    await sendQuickValue(message);
    core.listKeptMessages.mockResolvedValue([]);
    await sendQuickValue(message, pick);
    expect(core.captureValue).toHaveBeenCalledTimes(2);
    expect(core.finishKeptMessage).not.toHaveBeenCalled();
  });
});

describe("createOffered", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    core.acceptMetricOffer.mockResolvedValue({ metric: { slug: "weight", name: "Weight" }, parts: [] });
    core.listKeptMessages.mockResolvedValue([]);
  });

  it("passes only the checked yes to the core", async () => {
    expect(await createOffered("k", { part: 0, words: "Weight 75", metric: "other", more: true })).toEqual({ answers: [], keptId: null });
    expect(core.acceptMetricOffer).toHaveBeenCalledWith(actor, { keptId: "k", part: 0, words: "Weight 75", source: "web_form" });
  });

  it("refuses a yes without the words of an offer", async () => {
    expect(await createOffered("k", { part: 0 })).toEqual({ error: "no longer offered" });
    expect(await createOffered("k", undefined)).toEqual({ error: "no longer offered" });
    expect(core.acceptMetricOffer).not.toHaveBeenCalled();
  });
});
