import { afterEach, expect, it, vi } from "vitest";
import { restFetch } from "./db";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("leaves the client's own fetch alone without the setting", () => {
  vi.stubEnv("SUPABASE_REST_URL", "");
  expect(restFetch("http://proxy:8000")).toBeUndefined();
});

it("sends queries straight to PostgREST, with what the client put on them, and nothing else", async () => {
  vi.stubEnv("SUPABASE_REST_URL", "http://rest:3000/");
  const asked: [unknown, unknown][] = [];
  vi.stubGlobal("fetch", async (input: unknown, init: unknown) => (asked.push([input, init]), new Response("[]")));
  const go = restFetch("http://proxy:8000")!;
  const init = { method: "GET", headers: { Authorization: "Bearer x" } };
  await go("http://proxy:8000/rest/v1/metrics?select=id&id=eq.1", init);
  await go(new URL("http://proxy:8000/rest/v1/rpc/fn"), init);
  await go("http://proxy:8000/auth/v1/user", init);
  await go("http://elsewhere/rest/v1/metrics", init);
  expect(asked).toEqual([
    ["http://rest:3000/metrics?select=id&id=eq.1", init], ["http://rest:3000/rpc/fn", init],
    ["http://proxy:8000/auth/v1/user", init], ["http://elsewhere/rest/v1/metrics", init],
  ]);
});
