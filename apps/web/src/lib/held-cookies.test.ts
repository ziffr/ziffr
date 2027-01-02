// A refused second request for a sign-in link leaves the first link working (GLOSSARY: Sign-in Code).
import { createServerClient } from "@supabase/ssr";
import { describe, expect, it } from "vitest";
import { heldCookies } from "./held-cookies";

const VERIFIER = "sb-auth-auth-token-code-verifier";

// The browser's cookies, across requests.
function browser() {
  const jar = new Map<string, string>();
  return {
    jar,
    store: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string) => { if (value) jar.set(name, value); else jar.delete(name); },
    },
  };
}

const answers = (status: number) => (async () => new Response(status === 200 ? "{}" : JSON.stringify({ code: status, msg: "refused" }), { status, headers: { "content-type": "application/json" } })) as typeof fetch;

async function ask(store: ReturnType<typeof browser>["store"], status: number) {
  const held = heldCookies(store);
  const client = createServerClient("http://auth.test", "anon", { cookies: held.cookies, global: { fetch: answers(status) } });
  const { error } = await client.auth.signInWithOtp({ email: "ada@example.test" });
  if (!error) held.keep();
  return error;
}

describe("asking for a sign-in link", () => {
  it("keeps the verifier of an accepted request", async () => {
    const { jar, store } = browser();
    expect(await ask(store, 200)).toBeNull();
    expect(jar.get(VERIFIER)).toBeTruthy();
    const first = jar.get(VERIFIER);
    expect(await ask(store, 200)).toBeNull();
    expect(jar.get(VERIFIER)).not.toBe(first);
  });

  it.each([429, 500])("leaves the earlier link's verifier after a request answered %i", async (status) => {
    const { jar, store } = browser();
    await ask(store, 200);
    const before = new Map(jar);
    expect(await ask(store, status)).not.toBeNull();
    expect(jar).toEqual(before);
  });
});
