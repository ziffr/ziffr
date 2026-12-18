// The package so far only registers the hook, and the hook cannot answer (spec 0119, ticket 8).
import { afterEach, expect, it, vi } from "vitest";
import type { Actor } from "../../../packages/core/src/actor";

vi.mock("../../../packages/core/src/feature-access", () => ({ featureAccess: async () => ({ kind: "flag", value: true }) }));

import { askWithOwnKey, unregisterAskOwnKey } from "../../../packages/core/src/ask-ziffr-hook";
import { registerAskZiffr } from "./index";

afterEach(() => unregisterAskOwnKey());

it("registers, and answers not available until the model loop exists", async () => {
  registerAskZiffr();
  expect(await askWithOwnKey({ actor: { personId: "p", workspaceId: "w", role: "member" } as Actor, workspaceId: "w", question: "why is churn up", app: "teams" })).toEqual({ kind: "not_available" });
});
