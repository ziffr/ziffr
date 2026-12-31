// Provisional values (GLOSSARY: Provisional value; spec 0149): when what a Feed was asked cannot be read, the value is
// refused and never recorded as an ordinary one.
import { describe, expect, it, vi } from "vitest";

let broken = "";
vi.mock("./db", () => ({
  db: () => ({
    from: (table: string) => {
      const data = table === "feeds" ? { person_id: "f" } : table === "metrics" ? { period: "month" } : table === "update_request_metrics" ? [{ request_id: 1 }] : [];
      const result = table === broken ? { data: null, error: new Error("no") } : { data, error: null };
      const q: object = new Proxy({}, { get: (_t, key) => (key === "then" ? (done: (r: unknown) => unknown) => done(result) : () => q) });
      return q;
    },
  }),
}));
vi.mock("./workspace-clock", () => ({ workspaceToday: async () => "2026-12-31" }));

describe("a value a Feed sends", () => {
  it.each(["feeds", "update_request_metrics", "update_requests"])("is refused when %s cannot be read", async (table) => {
    const { updateAskAnswered } = await import("./provisional");
    broken = table;
    await expect(updateAskAnswered("w", 1, "2026-12-01", "f", null)).rejects.toThrow("could not be recorded");
  });
});
