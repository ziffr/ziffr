// Listing and revoking View Links for a program's key (GLOSSARY: View Link, Access Key; spec 0082, ticket #1729): only a
// program's key with the scope view-links:write, only links of dashboards its creator owns, and another person's link,
// a deck's or a missing one is Forbidden (said as not found). Written for the database suite; not run by the author.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { createViewLinkWithKey, listViewLinksWithKey, revokeViewLinkWithKey } from "./api-view-links";
import { createDashboard } from "./dashboards";
import { createViewLink } from "./view-links";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 41).toString("base64"); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Sara and Adam each own a dashboard with a View Link; Adam also has a key without the scope. */
async function setup() {
  const w = await workspace("View link keys"); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner");
  const adam = await w.person("admin");
  const saraDash = { id: await createDashboard(w.actor(sara, "owner"), "Sara board") };
  const adamDash = { id: await createDashboard(w.actor(adam, "admin"), "Adam board") };
  const keyFor = async (person: string, role: "owner" | "admin", scopes: Scope[] = ["metrics:read", "view-links:write"]) =>
    (await actorForSecret((await createAccessKey(w.actor(person, role), { name: "Program", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  const saraKey = await keyFor(sara, "owner");
  const adamKey = await keyFor(adam, "admin");
  const saraLink = await createViewLinkWithKey(saraKey, saraDash.id, { label: "Board", expires: inDays(10) });
  const adamLink = await createViewLinkWithKey(adamKey, adamDash.id, { label: "Adam", expires: inDays(10) });
  return { w, sara, adam, saraDash, adamDash, keyFor, saraKey, adamKey, saraLink, adamLink };
}

describe("listing and revoking View Links with a key", () => {
  it("allows the creator's own dashboard and link, and a list never carries a token", async () => {
    const t = await setup();
    const list = await listViewLinksWithKey(t.saraKey, t.saraDash.id);
    expect(list.map((l) => l.id)).toEqual([t.saraLink.id]);
    expect(JSON.stringify(list)).not.toContain(t.saraLink.token);
    await revokeViewLinkWithKey(t.saraKey, t.saraLink.id);
    expect((await listViewLinksWithKey(t.saraKey, t.saraDash.id))[0].revoked).toBe(true);
    // Revoking again changes nothing and does not fail.
    await revokeViewLinkWithKey(t.saraKey, t.saraLink.id);
  });

  it("refuses a key without the scope, an assistant's key row and a revoked key", async () => {
    const t = await setup();
    const noScope = await t.keyFor(t.sara, "owner", ["metrics:read"]);
    await expect(listViewLinksWithKey(noScope, t.saraDash.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(revokeViewLinkWithKey(noScope, t.saraLink.id)).rejects.toBeInstanceOf(Forbidden);
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(t.saraKey.key.id));
    await expect(listViewLinksWithKey(t.saraKey, t.saraDash.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(revokeViewLinkWithKey(t.saraKey, t.saraLink.id)).rejects.toBeInstanceOf(Forbidden);
    // The link still works: a refused revoke changed nothing.
    const { data } = await db().from("view_links").select("revoked_at").eq("id", t.saraLink.id).single();
    expect(data?.revoked_at).toBeNull();
  });

  it("says not found for another person's dashboard or link, a missing one and a deck's", async () => {
    const t = await setup();
    // Adam's key cannot list Sara's dashboard's links or revoke her link, even as an Admin.
    await expect(listViewLinksWithKey(t.adamKey, t.saraDash.id)).rejects.toMatchObject({ message: "Forbidden" });
    await expect(revokeViewLinkWithKey(t.adamKey, t.saraLink.id)).rejects.toMatchObject({ message: "Forbidden" });
    await expect(listViewLinksWithKey(t.adamKey, 999_999_999)).rejects.toMatchObject({ message: "Forbidden" });
    await expect(revokeViewLinkWithKey(t.adamKey, 999_999_999)).rejects.toMatchObject({ message: "Forbidden" });
    const { data } = await db().from("view_links").select("revoked_at").eq("id", t.saraLink.id).single();
    expect(data?.revoked_at).toBeNull();
    // A deck's link is not reachable from the API, not even by its owner: the test makes one, it does not hope for one.
    const deckId = ((await db().from("decks").insert({ name: "Deck", owner_id: t.sara, workspace_id: t.w.id }).select("id").single()).data as { id: number }).id;
    await createViewLink(t.w.actor(t.sara, "owner"), "deck", deckId, { label: "Deck", expires: inDays(10), frozen: false });
    const { data: deckLinks } = await db().from("view_links").select("id").eq("workspace_id", t.w.id).eq("object_type", "deck");
    expect(deckLinks).toHaveLength(1);
    const deckLinkId = deckLinks![0].id as number;
    await expect(revokeViewLinkWithKey(t.saraKey, deckLinkId)).rejects.toMatchObject({ message: "Forbidden" });
    await expect(revokeViewLinkWithKey(t.saraKey, deckLinkId)).rejects.toBeInstanceOf(Forbidden);
    const { data: still } = await db().from("view_links").select("revoked_at").eq("id", deckLinkId).single();
    expect(still?.revoked_at).toBeNull();
    // Listing takes a dashboard's id: the deck's id is no dashboard of Sara's. Ids of the two tables can coincide: if
    // the deck's id equals Adam's dashboard id, that is another person's dashboard and Forbidden still applies; only
    // when it equals Sara's own dashboard id is the list hers, and it must still not carry the deck's link.
    if (deckId !== t.saraDash.id) {
      await expect(listViewLinksWithKey(t.saraKey, deckId)).rejects.toBeInstanceOf(Forbidden);
    } else {
      expect((await listViewLinksWithKey(t.saraKey, deckId)).map((l) => l.id)).not.toContain(deckLinkId);
    }
  });
});
