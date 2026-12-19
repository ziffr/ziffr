// Before the run: checks that the stack and the app are local and answering, and removes what a killed earlier run left.
// Workspaces and people are made per test by the `people` fixture (fixtures.ts), not here.
import { appUrl, stack } from "./support/stack";
import { adminClient, removeStale } from "./support/world";

/** Playwright's global setup. */
export default async function globalSetup() {
  const s = stack(); // refuses anything that is not local
  const up = await fetch(appUrl(), { redirect: "manual" }).then((r) => r.status < 500, () => false);
  if (!up) throw new Error(`The app does not answer at ${appUrl()}: start it (pnpm prototype, or pnpm dev on a running stack) or set ZIFFR_TEST_URL.`);
  await removeStale(adminClient(s));
}
