// The hook registered by the package: with no key opened it gives step 5's fixed reply (spec 0119).
import { afterEach, expect, it, vi } from "vitest";
import type { Actor } from "../../../packages/core/src/actor";

vi.mock("../../../packages/core/src/model-key", () => ({ openModelKeyForLoop: async () => ({ kind: "off" }), noteModelKeyOutcome: async () => {} }));

import { askWithOwnKey, unregisterAskOwnKey } from "../../../packages/core/src/ask-ziffr-hook";
import { registerAskZiffr } from "./index";

afterEach(() => unregisterAskOwnKey());

it("registers, and answers not available while the Workspace has no usable key", async () => {
  registerAskZiffr();
  const featureAccess = await import("../../../packages/core/src/feature-access");
  vi.spyOn(featureAccess, "featureAccess").mockResolvedValue({ kind: "flag", value: true } as never);
  expect(await askWithOwnKey({ actor: { personId: "p", workspaceId: "w", role: "member" } as Actor, workspaceId: "w", question: "why is churn up", app: "teams" })).toEqual({ kind: "not_available" });
});
