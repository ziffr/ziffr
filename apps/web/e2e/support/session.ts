// A signed-in browser session as the app's own sign-in keeps it: the Supabase session in cookies (what @supabase/ssr
// reads), saved as a Playwright storageState file. No route of the app is added for tests; the person signs in with
// the normal password grant of the local sign-in service, and the app sees the same cookies a browser would hold.
import { createClient } from "@supabase/supabase-js";
import type { Stack } from "./stack";
import { appUrl } from "./stack";
import type { Person } from "./world";

type Cookie = { name: string; value: string; domain: string; path: string; expires: number; httpOnly: boolean; secure: boolean; sameSite: "Lax" };
export type StorageState = { cookies: Cookie[]; origins: [] };

const CHUNK = 3180; // the size @supabase/ssr splits a long cookie at

/** The storageState of a person signed in on the app: the session as the cookies the app reads (name from the stack's host, as @supabase/ssr names it). */
export async function signedInState(s: Stack, p: Person): Promise<StorageState> {
  const client = createClient(s.url, s.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: p.email, password: p.password });
  if (error || !data.session) throw new Error(`E2E setup failed: ${p.name} could not sign in (${error?.message}).`);
  const value = "base64-" + Buffer.from(JSON.stringify(data.session)).toString("base64url");
  const base = `sb-${new URL(s.url).hostname.split(".")[0]}-auth-token`;
  const parts = value.length <= CHUNK ? [[base, value]] : (value.match(new RegExp(`.{1,${CHUNK}}`, "g")) ?? []).map((c, i) => [`${base}.${i}`, c]);
  const host = new URL(appUrl());
  const expires = Math.floor(Date.now() / 1000) + 400 * 86_400;
  return { cookies: parts.map(([name, v]) => ({ name, value: v, domain: host.hostname, path: "/", expires, httpOnly: false, secure: false, sameSite: "Lax" as const })), origins: [] };
}
