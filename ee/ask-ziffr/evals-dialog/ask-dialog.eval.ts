// Entry of the paid Ask Ziffr dialog run (see ../src/evals-dialog-run.ts): `pnpm --filter @ziffr/ee-ask-ziffr eval:ask-dialog`.
// Skips with a plain message without ANTHROPIC_API_KEY; fails the run when any scenario fails.
import { expect, it } from "vitest";
import { runDialogEvals } from "../src/evals-dialog-run";

it("runs the Ask Ziffr dialog scenarios", async () => {
  const r = await runDialogEvals({ env: process.env });
  expect(r.exitCode, "see the table above").toBe(0);
});
