// The consent screen's permissions for acting after a yes (spec 0134, ticket #3598), with the switch on. The "off"
// position is in consent-after-a-yes-off.test.ts.
import { describe, expect, it, vi } from "vitest";

vi.mock("@ziffr/core/after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));

import { AFTER_YES_SCOPES } from "@ziffr/core/actor";
import { offeredScopes, selectAllScopes, type ConsentWorkspace } from "./consent-choice";

const admin: ConsentWorkspace = { id: "a", name: "A", canCreate: true, canInvite: true };
const member: ConsentWorkspace = { id: "m", name: "M", canCreate: true, canInvite: false };

describe("acting after a yes on the consent screen", () => {
  it("is offered, inviting only where the person may invite", () => {
    for (const s of AFTER_YES_SCOPES) expect(offeredScopes([admin])).toContain(s);
    expect(offeredScopes([member])).not.toContain("people:invite");
    expect(offeredScopes([member])).toContain("shares:confirm");
  });

  it("is never ticked by Select all, and a tick of the person's stays", () => {
    const listed = offeredScopes([admin]);
    expect(selectAllScopes(listed, []).filter((s) => AFTER_YES_SCOPES.includes(s))).toEqual([]);
    expect(selectAllScopes(listed, ["addresses:new"]).filter((s) => AFTER_YES_SCOPES.includes(s))).toEqual(["addresses:new"]);
  });
});
