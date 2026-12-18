// The seam of Ask Ziffr with an own key (spec 0119, "Free or paid"): without the package, or without the plan key, step 5 has no
// answer and keeps its fixed reply; nothing free imports the paid package.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";

const access = vi.hoisted(() => ({ value: true }));
vi.mock("./feature-access", () => ({ featureAccess: async () => ({ key: "ask_with_own_key", kind: "flag", value: access.value }) }));

import { askWithOwnKey, registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";

const actor = { personId: "p", workspaceId: "w", role: "member" } as Actor;
const ask = (question: string) => askWithOwnKey({ actor, workspaceId: "w", question, app: "slack" });

afterEach(() => { unregisterAskOwnKey(); access.value = true; });

describe("askWithOwnKey", () => {
  it("is not available without the package registered", async () => {
    expect(await ask("why is churn up")).toEqual({ kind: "not_available" });
  });
  it("answers through the registered code where the plan includes it", async () => {
    const hook = vi.fn(async () => ({ kind: "answered" as const, text: "Because." }));
    registerAskOwnKey(hook);
    expect(await ask("why is churn up")).toEqual({ kind: "answered", text: "Because." });
    expect(hook).toHaveBeenCalledWith({ actor, workspaceId: "w", question: "why is churn up", app: "slack" });
  });
  it("never calls the registered code where the plan lacks the key", async () => {
    const hook = vi.fn(async () => ({ kind: "answered" as const, text: "Because." }));
    registerAskOwnKey(hook);
    access.value = false;
    expect(await ask("why is churn up")).toEqual({ kind: "not_available" });
    expect(hook).not.toHaveBeenCalled();
  });
  it("refuses a question over 300 characters and survives a failing hook", async () => {
    const hook = vi.fn(async () => { throw new Error("provider said no"); });
    registerAskOwnKey(hook);
    expect(await ask("x".repeat(301))).toEqual({ kind: "not_available" });
    expect(hook).not.toHaveBeenCalled();
    expect(await ask("why is churn up")).toEqual({ kind: "not_available" });
  });
});

describe("paid only adds", () => {
  it("has no free code importing ee/ask-ziffr (only the server's start file may)", () => {
    const roots = [__dirname, join(__dirname, "../../../apps/web/src"), join(__dirname, "../../sdk/src"), join(__dirname, "../../mcp/src")];
    const bad: string[] = [];
    for (const root of roots) {
      for (const f of readdirSync(root, { recursive: true }) as string[]) {
        if (!/\.tsx?$/.test(f) || /(^|\/)node_modules\//.test(f) || /\.test\.tsx?$/.test(f) || f.endsWith("instrumentation-node.ts")) continue;
        if (/(from|import\()\s*["'][^"']*(@ziffr\/ee-ask-ziffr|ee\/ask-ziffr)/.test(readFileSync(join(root, f), "utf8"))) bad.push(`${root}/${f}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
