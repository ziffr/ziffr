// Strict reads of dashboards and decks fail closed (GLOSSARY: Share): a failed page throws, it never passes for "none".
import { describe, expect, it, vi } from "vitest";

const page = (data: unknown[] | null, error: unknown) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "range"]) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error }).then(ok);
  return q;
};
let failing = true;
vi.mock("./db", () => ({ db: () => ({ from: () => page(failing ? null : [], failing ? { message: "down" } : null) }) }));

import { visibleDashboards, visibleDecks } from "./access";

describe("visibleDashboards and visibleDecks, strict", () => {
  it("throw when a page cannot be read", async () => {
    failing = true;
    await expect(visibleDashboards("w", "p", [], true)).rejects.toThrow("could not be read");
    await expect(visibleDecks("w", "p", [], true)).rejects.toThrow("could not be read");
  });
  it("read an empty Workspace as empty when the read worked", async () => {
    failing = false;
    expect(await visibleDashboards("w", "p", [], true)).toEqual([]);
    expect(await visibleDecks("w", "p", [], true)).toEqual([]);
  });
});
