// The Organisation Log is classified for the demo (spec 0114): closed, so a visitor to the interactive demo can never write it.
import { describe, expect, it } from "vitest";
import { db } from "./db";

describe("the demo and the Organisation Log", () => {
  it("lists organisation_log as closed, and no table is left unclassified", async () => {
    const { data } = await db().from("demo_closed_tables").select("table_name").in("table_name", ["organisation_log"]);
    expect((data ?? []).map((r) => r.table_name)).toEqual(["organisation_log"]);
    expect((await db().rpc("demo_unclassified_tables")).data).toEqual([]);
  });
});
