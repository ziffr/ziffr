// Promotion (spec 0136): the Workspaces and new owners the screens offer, against the database.
import type { Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { promotionOwners, promotionTargets } from "./index";

const made = { people: [] as string[], workspaces: [] as string[], organisations: [] as string[] };

async function person(name: string): Promise<string> {
  const id = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id, name, role: "", color: "#000", email: null, slack_handle: null }).throwOnError();
  made.people.push(id);
  return id;
}

async function workspace(organisationId: string | null, members: [string, string][]): Promise<string> {
  const { data } = await db().from("workspaces").insert({ name: `W ${crypto.randomUUID()}`, organisation_id: organisationId }).select("id").single().throwOnError();
  made.workspaces.push(data!.id);
  for (const [user_id, role] of members) await db().from("memberships").insert({ workspace_id: data!.id, user_id, role }).throwOnError();
  return data!.id as string;
}

async function organisation(): Promise<string> {
  const { data } = await db().from("organisations").insert({ name: `Org ${crypto.randomUUID()}` }).select("id").single().throwOnError();
  made.organisations.push(data!.id);
  return data!.id as string;
}

afterAll(async () => {
  for (const id of made.workspaces) await db().from("workspaces").delete().eq("id", id);
  for (const id of made.organisations) await db().from("organisations").delete().eq("id", id);
  for (const id of made.people) await db().from("profiles").delete().eq("id", id);
});

describe("promotionTargets and promotionOwners", () => {
  it("offers only Workspaces of the same Organisation that the person owns, and Members who may own a part", async () => {
    const [me, member, guest, other] = [await person("Me"), await person("Mia"), await person("Gus"), await person("Other")];
    const org = await organisation();
    const from = await workspace(org, [[me, "owner"]]);
    const to = await workspace(org, [[me, "owner"], [member, "member"], [guest, "guest"]]);
    await workspace(org, [[other, "owner"], [me, "admin"]]);
    await workspace(await organisation(), [[me, "owner"]]);
    const actor = { workspaceId: from, personId: me, role: "owner" } as Actor;

    expect((await promotionTargets(actor)).map((t) => t.id)).toEqual([to]);
    expect(await promotionTargets({ ...actor, role: "admin" })).toEqual([]);
    expect((await promotionOwners(actor, to)).map((p) => p.name)).toEqual(["Me", "Mia"]);
    await expect(promotionOwners({ ...actor, personId: member }, to)).rejects.toThrow();
  });
});
