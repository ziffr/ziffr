import { describe, expect, it, vi } from "vitest";
import { once } from "./once";

const who = { personId: "p1", workspaceId: "w1" };
const form = (token: string, name = "test") => {
  const f = new FormData();
  f.set("once", token);
  f.set("name", name);
  return f;
};

describe("once", () => {
  it("answers a second send of the same form with the first answer", async () => {
    const work = vi.fn(async () => ({ slug: "test" }));
    const [a, b] = await Promise.all([once(who, form("a"), work), once(who, form("a"), work)]);
    expect(await once(who, form("a"), work)).toBe(a);
    expect(b).toBe(a);
    expect(work).toHaveBeenCalledTimes(1);
  });
  it("runs again for another token, another field or another person", async () => {
    const work = vi.fn(async () => 1);
    await once(who, form("b"), work);
    await once(who, form("c"), work);
    await once(who, form("b", "other"), work);
    await once({ ...who, personId: "p2" }, form("b"), work);
    expect(work).toHaveBeenCalledTimes(4);
  });
  it("forgets a refusal and a failure", async () => {
    await once(who, form("d"), async () => null);
    await expect(once(who, form("d"), async () => { throw new Error("no"); })).rejects.toThrow("no");
    expect(await once(who, form("d"), async () => 2)).toBe(2);
  });
});
