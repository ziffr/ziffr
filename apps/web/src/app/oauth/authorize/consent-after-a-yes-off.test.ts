// While the switch is off (spec 0134, ticket #3598), the consent screen offers nothing for acting after a yes.
import { describe, expect, it } from "vitest";
import { AFTER_YES_SCOPES } from "@ziffr/core/actor";
import { offeredScopes } from "./consent-choice";

describe("acting after a yes on the consent screen, switched off", () => {
  it("is not offered", () => {
    expect(offeredScopes([{ id: "a", name: "A", canCreate: true, canInvite: true }]).filter((s) => AFTER_YES_SCOPES.includes(s))).toEqual([]);
  });
});
