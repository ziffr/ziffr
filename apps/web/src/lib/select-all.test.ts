// What "Select all" shows and ticks.
import { describe, expect, it } from "vitest";
import type { Scope } from "@ziffr/core/actor";
import { selectAllState, selectAllToggled } from "./select-all";

const listed: Scope[] = ["metrics:read", "values:submit", "exports:read"];
const tickable: Scope[] = ["metrics:read", "values:submit"];

describe("Select all", () => {
  it("is empty, partly ticked or ticked", () => {
    expect(selectAllState(listed, tickable, [])).toEqual({ checked: false, indeterminate: false });
    expect(selectAllState(listed, tickable, ["values:submit"])).toEqual({ checked: false, indeterminate: true });
    expect(selectAllState(listed, tickable, ["exports:read"])).toEqual({ checked: false, indeterminate: true });
    expect(selectAllState(listed, tickable, tickable)).toEqual({ checked: true, indeterminate: false });
  });

  it("ticks what it can, unticks a Scheduled Export's permission and leaves other lists alone", () => {
    expect(selectAllToggled(listed, tickable, ["decks:read", "values:submit"])).toEqual(["decks:read", "metrics:read", "values:submit"]);
    expect(selectAllToggled(listed, tickable, ["exports:read"])).toEqual(tickable);
  });

  it("clears the whole list when ticked, and nothing else", () => {
    expect(selectAllToggled(listed, tickable, ["decks:read", ...tickable])).toEqual(["decks:read"]);
  });
});
