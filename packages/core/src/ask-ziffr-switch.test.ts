// The Installation-wide off switch of Ask Ziffr (spec 0119): on unless the setting says false; off, the hook never reaches the plan or the code.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { INSTALLATION_SETTINGS } from "./installation-catalogue";

const state = vi.hoisted(() => ({ settings: {} as Record<string, string | undefined> }));
vi.mock("./settings-in-effect", () => ({ settingsInEffectFresh: async () => state.settings }));
const featureAccess = vi.hoisted(() => vi.fn(async () => ({ key: "ask_with_own_key", kind: "flag", value: true })));
vi.mock("./feature-access", () => ({ featureAccess }));

import { ASK_ZIFFR_SETTING, askZiffrChosenOn, askZiffrInstallationOn } from "./ask-ziffr-switch";
import { askWithOwnKey, registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";

afterEach(() => { unregisterAskOwnKey(); state.settings = {}; featureAccess.mockClear(); });

describe("askZiffrChosenOn", () => {
  it("is on by default and for anything but false", () => {
    expect(askZiffrChosenOn({})).toBe(true);
    expect(askZiffrChosenOn({ [ASK_ZIFFR_SETTING]: "" })).toBe(true);
    expect(askZiffrChosenOn({ [ASK_ZIFFR_SETTING]: "true" })).toBe(true);
    expect(askZiffrChosenOn({ [ASK_ZIFFR_SETTING]: " False " })).toBe(false);
  });
  it("is a setting of the Installation Settings page", () => {
    const s = INSTALLATION_SETTINGS.find((x) => x.name === ASK_ZIFFR_SETTING);
    expect(s?.section).toBe("ask_ziffr");
    expect(s?.secret).toBe(false);
  });
});

describe("askWithOwnKey with the Installation switch", () => {
  const input = { actor: { personId: "p", workspaceId: "w", role: "member" } as Actor, workspaceId: "w", question: "why is churn up", app: "slack" as const };
  it("answers while the switch is on", async () => {
    registerAskOwnKey(async () => ({ kind: "answered", text: "Because." }));
    expect(await askZiffrInstallationOn()).toBe(true);
    expect(await askWithOwnKey(input)).toEqual({ kind: "answered", text: "Because." });
  });
  it("gives the fixed reply and calls nothing while it is off", async () => {
    const hook = vi.fn(async () => ({ kind: "answered" as const, text: "Because." }));
    registerAskOwnKey(hook);
    state.settings = { [ASK_ZIFFR_SETTING]: "false" };
    expect(await askZiffrInstallationOn()).toBe(false);
    expect(await askWithOwnKey(input)).toEqual({ kind: "not_available" });
    expect(hook).not.toHaveBeenCalled();
    expect(featureAccess).not.toHaveBeenCalled();
  });
});
