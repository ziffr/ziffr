// Sign-in (GLOSSARY: Workspace): a person just made for an account is found at once, also while a page renders.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { linkedPerson } from "./erase-person";

/** What React does to `fetch` while it renders a page: a GET without a signal is answered once, then from memory. */
function asInARender() {
  const real = globalThis.fetch;
  const seen = new Map<string, Promise<Response>>();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.signal || (init?.method ?? "GET") !== "GET") return real(input, init);
    const key = String(input);
    let answer = seen.get(key);
    if (!answer) seen.set(key, (answer = real(input, init)));
    return (await answer).clone();
  });
}

const made: string[] = [];
const accounts: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  if (made.length) await db().from("profiles").delete().in("id", made.splice(0));
  for (const id of accounts.splice(0)) await db().auth.admin.deleteUser(id);
});

describe("linkedPerson", () => {
  it("finds the person made after it first found nobody, in one page render", async () => {
    const { data, error } = await db().auth.admin.createUser({ email: `linked-${crypto.randomUUID()}@example.test`, email_confirm: true });
    expect(error).toBeNull();
    const account = data.user!.id;
    accounts.push(account);
    asInARender();
    expect(await linkedPerson(account)).toBeNull();
    const id = crypto.randomUUID();
    made.push(id);
    expect((await db().from("profiles").insert({ id, auth_user_id: account, name: "New person", role: "", color: "#888888" })).error).toBeNull();
    expect(await linkedPerson(account)).toEqual({ personId: id, erased: false });
  });
});
