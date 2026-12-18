// Entry of the paid Ask Ziffr scenario run (see ../src/evals-run.ts): `pnpm --filter @ziffr/ee-ask-ziffr eval:ask-ziffr`.
// Skips with a plain message without ANTHROPIC_API_KEY; fails the run when any scenario fails.
import { expect, it } from "vitest";
import { runAskEvals } from "../src/evals-run";

it("runs the Ask Ziffr scenarios", async () => {
  const r = await runAskEvals({ env: process.env });
  expect(r.exitCode, "see the table above").toBe(0);
});
