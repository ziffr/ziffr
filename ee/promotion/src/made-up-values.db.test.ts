// Made-up values (spec 0136): only an Owner of a held Workspace fills them, only for past periods without a value.
import { afterAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { removeMadeUpValues, setHoldWhatGoesOut } from "@ziffr/core/held-sending-settings";
import { createMetric } from "@ziffr/core/metrics";
import { fillMadeUpValues, MADE_UP_PERIODS } from "./made-up-values";

const cleanups: (() => PromiseLike<unknown>)[] = [];
afterAll(async () => { for (const c of cleanups.reverse()) await c(); });

describe("made-up values", () => {
  it("are filled by an Owner of a held Workspace, marked, and removable", async () => {
    const personId = `t-${crypto.randomUUID()}`;
    await db().from("profiles").insert({ id: personId, name: "Made-up owner", role: "", color: "#000", email: null, slack_handle: null }).throwOnError();
    const { data } = await db().from("workspaces").insert({ name: `made up ${crypto.randomUUID()}` }).select("id").single().throwOnError();
    const workspaceId = data!.id as string;
    cleanups.push(() => db().from("profiles").delete().eq("id", personId).throwOnError(), async () => { await db().from("workspaces").delete().eq("id", workspaceId).throwOnError(); });
    await db().from("memberships").insert({ workspace_id: workspaceId, user_id: personId, role: "owner" }).throwOnError();
    const owner = { workspaceId, personId, role: "owner" } as Actor;
    const metric = (await createMetric(owner, { name: "Visitors" }, { recordCreated: async () => {}, promptSubmitter: async () => {} })) as { id: number };

    await expect(fillMadeUpValues(owner, [metric.id])).rejects.toThrow(/holds what goes out/);
    await setHoldWhatGoesOut(owner, true);
    await expect(fillMadeUpValues({ ...owner, role: "admin" }, [metric.id])).rejects.toBeInstanceOf(Forbidden);
    await expect(fillMadeUpValues(owner, [])).rejects.toThrow(/Choose/);
    await expect(fillMadeUpValues(owner, [-1])).rejects.toThrow(/cannot be made up/);
    expect(await fillMadeUpValues(owner, [metric.id])).toBe(MADE_UP_PERIODS);
    expect(await fillMadeUpValues(owner, [metric.id])).toBe(0);
    const rows = await db().from("observations").select("made_up").eq("workspace_id", workspaceId).throwOnError();
    expect(rows.data!.every((r) => r.made_up)).toBe(true);
    expect(await removeMadeUpValues(owner)).toBe(MADE_UP_PERIODS);
  });
});
