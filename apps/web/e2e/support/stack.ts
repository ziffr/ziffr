// The local Supabase stack and the app the UI tests (apps/web/e2e) run against (GLOSSARY: Workspace, Actor).
// Safety rule: these tests create people, sign them in and change data. They run against an app and a stack on THIS
// machine only; a live address stops the run before anything is written. `ZIFFR_E2E_ALLOW_REMOTE` does not exist on purpose.
import { execFileSync } from "node:child_process";

export type Stack = { url: string; anonKey: string; serviceKey: string };

/** The app the tests open (`ZIFFR_TEST_URL`, like the phone check); default http://localhost:3000. */
export const appUrl = () => process.env.ZIFFR_TEST_URL ?? "http://localhost:3000";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal"]);

/** Stops the run unless the address is a machine-local one (never app.ziffr.net or any other live server). */
export function assertLocal(address: string, what: string) {
  const host = new URL(address).hostname;
  if (!LOCAL_HOSTS.has(host)) throw new Error(`UI tests with several people only run against a local ${what}; "${host}" is not local. See docs/guides/ui-tests-with-several-people.md.`);
}

/** Address and keys of the stack: from SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY when set (as in CI), else from `supabase status` (ZIFFR_STACK_WORKDIR names another stack's folder). */
export function stack(): Stack {
  let { SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if (!url || !anonKey || !serviceKey) {
    const workdir = process.env.ZIFFR_STACK_WORKDIR ? ["--workdir", process.env.ZIFFR_STACK_WORKDIR] : [];
    let status: { API_URL?: string; ANON_KEY?: string; SERVICE_ROLE_KEY?: string };
    try {
      status = JSON.parse(execFileSync("supabase", ["status", "-o", "json", ...workdir], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      throw new Error("Local Supabase does not answer: start it with `pnpm stack`, or set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY of a local stack (ZIFFR_STACK_WORKDIR names another stack's folder).");
    }
    url ??= status.API_URL; anonKey ??= status.ANON_KEY; serviceKey ??= status.SERVICE_ROLE_KEY;
  }
  if (!url || !anonKey || !serviceKey) throw new Error("The stack's address or keys are missing.");
  assertLocal(url, "Supabase stack");
  assertLocal(appUrl(), "app");
  return { url, anonKey, serviceKey };
}
