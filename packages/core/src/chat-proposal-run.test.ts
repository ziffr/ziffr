// The executor of Chat Proposals reaches values only through the core functions the API routes use (spec 0123, ticket 3): a static check.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
// Comments may name the lower functions (to say why they are not called); only code counts.
const executor = src("./chat-proposal-run.ts").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
const batchRoute = src("../../../apps/web/src/app/api/v1/observations/route.ts");
const undoRoute = src("../../../apps/web/src/app/api/v1/metrics/[slug]/observations/undo/route.ts");

describe("the executor of Chat Proposals", () => {
  it("writes values only through submitObservations and undoes only through undoObservation, as the routes do", () => {
    for (const fn of ["submitObservations", "assertRoomForValues"]) { expect(executor).toContain(fn); expect(batchRoute).toContain(fn); }
    expect(executor).toContain("undoObservation");
    expect(undoRoute).toContain("undoObservation");
  });
  it("never touches the tables of values or a lower write function itself", () => {
    expect(executor).not.toMatch(/from\("observations"\)|from\("breakdown_rows"\)/);
    expect(executor).not.toMatch(/\bsubmitValue\b|\bsubmitObservation\b|\bundoValue\b/);
  });
});
