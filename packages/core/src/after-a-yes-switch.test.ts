// While the switch is off (spec 0134, ticket #3598; GLOSSARY: Assistants act after a yes), nothing offers or grants the
// permissions for acting after a yes. The "on" position is in after-a-yes.db.test.ts.
import { describe, expect, it } from "vitest";
import { AFTER_YES_SCOPES, ASSISTANT_SCOPES, type Actor, type KeyActor } from "./actor";
import { assertMayActAfterYes } from "./after-a-yes";
import { setAssistantsActAfterYes } from "./workspace-settings";
import { checkKeyRequest } from "./access-keys";
import { requestedScopes } from "./assistant-connections";

const owner: Actor = { personId: "p", workspaceId: "w", role: "owner" };
const later = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

describe("acting after a yes, switched off", () => {
  it("offers none of the permissions to an assistant, asked for or not", () => {
    expect(ASSISTANT_SCOPES.filter((s) => AFTER_YES_SCOPES.includes(s))).toEqual([]);
    expect(requestedScopes(AFTER_YES_SCOPES.join(" "))).toEqual([]);
  });

  it("grants none of them to an assistant or a program's key", () => {
    for (const scope of AFTER_YES_SCOPES) for (const assistant of [true, false])
      expect(() => checkKeyRequest(owner, ["shares:confirm", scope], later, { assistant })).toThrow("act after a yes");
  });

  it("lets no connection act, whatever it holds, and keeps the Workspace setting shut", async () => {
    for (const scope of AFTER_YES_SCOPES)
      await expect(assertMayActAfterYes({ ...owner, key: { id: "k", scopes: [scope] } } as KeyActor, scope)).rejects.toThrow("Forbidden");
    await expect(setAssistantsActAfterYes(owner, true)).rejects.toThrow("cannot act after a yes yet");
  });
});
