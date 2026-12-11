// insertKey fails closed: a profile that cannot be read makes no key (GLOSSARY: Access Key).
import { describe, expect, it, vi } from "vitest";

const insert = vi.fn();
vi.mock("../db", () => ({
  db: () => ({ from: (t: string) => (t === "profiles"
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "boom" } }) }) }) }
    : { insert }) }),
}));
import { insertKey } from "./key-store";

describe("insertKey", () => {
  it("makes no key when the maker's profile cannot be read", async () => {
    await expect(insertKey({ workspace_id: "w", created_by: "p", name: "k", scopes: ["read"] as never, expires_on: "2030-01-01" })).rejects.toThrow("The key could not be created.");
    expect(insert).not.toHaveBeenCalled();
  });
});
