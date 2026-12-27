// The first Workspace Key, made while a page renders (GLOSSARY: Workspace Key; spec 0028): the render must hold the
// new key, not the empty answer it read before the key existed.
import { randomBytes } from "node:crypto";
import { expect, test, vi } from "vitest";

const stored: Record<string, unknown>[] = [];
// Stands for Next's render: a GET asked twice is answered from memory, unless it carries a signal of its own.
const memory = new Map<string, unknown>();

vi.mock("./db", () => ({
  db: () => ({
    rpc: async (_name: string, a: { p_wrapped: string; p_wrapper: string }) => {
      stored.push({ version: 1, wrapped: a.p_wrapped, wrapper: a.p_wrapper, retired_at: null, pending_until: null });
      return { data: true, error: null };
    },
    from: (table: string) => {
      let signal = false;
      const q = {
        select: () => q, eq: () => q, not: () => q, order: () => q,
        abortSignal: () => ((signal = true), q),
        maybeSingle: () => q,
        then: (done: (r: unknown) => unknown) => {
          const answer = () => ({ data: table === "workspace_keys" ? [...stored] : table === "workspaces" ? { keyed_at: null } : [], error: null });
          if (!signal && !memory.has(table)) memory.set(table, answer());
          return Promise.resolve(signal ? answer() : memory.get(table)).then(done);
        },
      };
      return q;
    },
  }),
}));

test("a key made in a render is the one the render holds", async () => {
  vi.stubEnv("ZIFFR_SECRETS_KEY", randomBytes(32).toString("base64"));
  const { workspaceCipher } = await import("./workspace-keys");
  const cipher = await workspaceCipher("6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b");
  expect(stored).toHaveLength(1);
  expect(cipher.sealing).toBeTruthy();
});
