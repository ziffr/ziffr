// Ask Ziffr's settings actions (spec 0119, ticket 10): what a browser sends is checked before the core is called.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => ({ saveModelKey: vi.fn(), replaceModelKey: vi.fn(), removeModelKey: vi.fn(), setModelKeyEnabled: vi.fn(), setAskCaps: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => undefined }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => ({ workspaceId: "w", personId: "p", role: "owner" }) }));
vi.mock("@ziffr/core/demo", () => ({ refuseInDemo: vi.fn() }));
vi.mock("@ziffr/core/model-key", () => ({ saveModelKey: core.saveModelKey, replaceModelKey: core.replaceModelKey, removeModelKey: core.removeModelKey, setModelKeyEnabled: core.setModelKeyEnabled }));
vi.mock("@ziffr/core/ask-usage", () => ({ setAskCaps: core.setAskCaps }));
import { removeAskKey, saveAskKey, setAskEnabled, setAskLimits } from "./ask-ziffr-actions";

const KEY = `sk-ant-api03-${"a".repeat(30)}`;
beforeEach(() => Object.values(core).forEach((f) => f.mockReset()));

describe("saveAskKey", () => {
  it("refuses an unknown provider, a missing tick and a missing or huge key, without calling the core", async () => {
    expect(await saveAskKey({ provider: "evil", key: KEY, privacyAcknowledged: true })).toEqual({ error: "Choose one of the providers in the list." });
    expect(await saveAskKey({ provider: "anthropic", key: KEY, privacyAcknowledged: "yes" as unknown as boolean })).toMatchObject({ error: expect.stringContaining("Tick the box") });
    expect(await saveAskKey({ provider: "anthropic", key: "", privacyAcknowledged: true })).toMatchObject({ error: expect.stringContaining("does not look like a key") });
    expect(await saveAskKey({ provider: "anthropic", key: "k".repeat(401), privacyAcknowledged: true })).toMatchObject({ error: expect.stringContaining("does not look like a key") });
    expect(core.saveModelKey).not.toHaveBeenCalled();
  });

  it("passes only the three fields on, and answers the core's plain words as they are", async () => {
    await saveAskKey({ provider: "anthropic", key: KEY, privacyAcknowledged: true, extra: 1 } as never);
    expect(core.saveModelKey).toHaveBeenCalledWith(expect.anything(), { provider: "anthropic", key: KEY, privacyAcknowledged: true });
    core.saveModelKey.mockRejectedValueOnce(new Error("Your provider refused this key."));
    expect(await saveAskKey({ provider: "anthropic", key: KEY, privacyAcknowledged: true })).toEqual({ error: "Your provider refused this key." });
  });
});

describe("the other actions", () => {
  it("send the switch as a real boolean and the caps as numbers", async () => {
    await setAskEnabled("false" as unknown as boolean);
    expect(core.setModelKeyEnabled).toHaveBeenCalledWith(expect.anything(), false);
    await setAskLimits("5" as unknown as number, 50);
    expect(core.setAskCaps).toHaveBeenCalledWith(expect.anything(), { person: 5, workspace: 50 });
    await removeAskKey();
    expect(core.removeModelKey).toHaveBeenCalled();
  });
});
