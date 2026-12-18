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
    expect(executor).not.toMatch(/from\("(observations|breakdown_rows|value_recordings)"\)/);
    expect(executor).not.toMatch(/\.rpc\("(undo_value|add_to_observation)"/);
    expect(executor).not.toMatch(/\bsubmitValue\b|\bsubmitObservation\b|\bsubmitValueTable\b|\bundoValue\b/);
    // The only functions it imports to change values are the shared ones of the routes.
    const fromApi = /import \{([^}]*)\} from "\.\/api-submissions"/.exec(executor)?.[1]?.split(",").map((x) => x.trim().replace(/^type /, "")).filter(Boolean).sort();
    expect(fromApi).toEqual(["ApiItemResult", "ApiValueItem", "assertRoomForValues", "resumedResults", "submitObservations", "undoObservation"].sort());
  });
});
