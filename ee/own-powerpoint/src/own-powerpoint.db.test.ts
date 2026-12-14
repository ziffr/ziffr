// Own PowerPoints in the core against the real database (spec 0118, ticket 5; GLOSSARY: Own PowerPoint): a file is its
// uploader's alone, a hostile or oversized one is never stored, it is sealed, the limit holds, and it goes with the
// uploader's membership.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Actor, Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { DemoReadOnly } from "@ziffr/core/demo";
import { removeMember } from "@ziffr/core/handover";
import { deleteOwnPowerpoint, forgetOldUploads, listOwnPowerpoints, OWN_POWERPOINT_LIMITS, uploadOwnPowerpoint } from "./own-powerpoint";
import { listOwnPowerpointPlaces } from "./fill-spots";
import { replaceOwnPowerpoint } from "./new-version";
import { openRows } from "@ziffr/core/sealed-columns";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { deck, paragraph, run, textBox } from "@ziffr/core/test/pptx-deck";
import { reencryptionJob } from "@ziffr/core/workspace-key-job";
import { forgetWorkspaceKey, isSealed } from "@ziffr/core/workspace-keys";

const FILE = deck(textBox(2, paragraph(run("Revenue 1"))));
const upload = (name = "Board.pptx", bytes: unknown = FILE) => ({ name, bytes });

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 79).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
}, 120_000);

async function ws() {
  const w = await workspace("Own PowerPoints");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  return w;
}
const rows = async (workspaceId: string) => (await db().from("own_powerpoints").select("id, person_id, name, content, bytes").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
const everything = (actor: Actor, id: string) => [
  () => listOwnPowerpoints(actor), () => uploadOwnPowerpoint(actor, upload()),
  () => replaceOwnPowerpoint(actor, id, upload("Taken.pptx")), () => deleteOwnPowerpoint(actor, id),
];

describe("an Own PowerPoint", () => {
  it("is kept sealed, replaced and deleted by its uploader, and recorded without its name", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const id = await uploadOwnPowerpoint(me, upload("C:\\docs\\Board.pptx"));
    const [stored] = await rows(w.id);
    expect(isSealed(stored.name)).toBe(true);
    expect(isSealed(stored.content)).toBe(true);
    const [opened] = await openRows("own_powerpoints", w.id, [stored]);
    expect(Buffer.from(opened.content, "base64").equals(Buffer.from(FILE))).toBe(true);
    expect(await listOwnPowerpoints(me)).toMatchObject([{ id, name: "Board.pptx", bytes: FILE.byteLength }]);
    await replaceOwnPowerpoint(me, id, upload("Second.pptx"));
    expect((await listOwnPowerpoints(me)).map((f) => f.name)).toEqual(["Second.pptx"]);
    await deleteOwnPowerpoint(me, id);
    expect(await rows(w.id)).toEqual([]);
    const events = (await db().from("audit_events").select("kind, object_name, details").eq("workspace_id", w.id).like("kind", "own_powerpoint.%").order("id").throwOnError()).data ?? [];
    expect(events.map((e) => e.kind)).toEqual(["own_powerpoint.uploaded", "own_powerpoint.replaced", "own_powerpoint.deleted"]);
    expect(events.every((e) => e.object_name === null)).toBe(true);
  });

  it("is nobody else's: not an Owner's, an Admin's or another Workspace's; Guests and Access Keys have none", async () => {
    const w = await ws();
    const creator = await w.person("member");
    const id = await uploadOwnPowerpoint(w.actor(creator, "member"), upload());
    for (const role of ["owner", "admin", "member"] as const) {
      const other = w.actor(await w.person(role), role);
      expect(await listOwnPowerpoints(other)).toEqual([]);
      await expect(replaceOwnPowerpoint(other, id, upload("Taken.pptx"))).rejects.toThrow("not there");
      await expect(deleteOwnPowerpoint(other, id)).rejects.toThrow("not there");
    }
    const elsewhere = await ws();
    const away = elsewhere.actor(await elsewhere.person("owner"), "owner");
    await expect(deleteOwnPowerpoint(away, id)).rejects.toThrow("not there");
    const guest = w.actor(await w.person("guest"), "guest");
    const key = { ...w.actor(creator, "member"), key: { id: 1, scopes: [] } } as unknown as Actor;
    for (const actor of [guest, w.actor(creator, "guest"), key]) {
      for (const op of everything(actor, id)) await expect(op()).rejects.toThrow(Forbidden);
    }
    expect(await rows(w.id)).toHaveLength(1);
  });

  it("is refused in the demo, in the core and in the database", async () => {
    const actor: Actor = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" };
    for (const op of everything(actor, randomUUID())) await expect(op()).rejects.toThrow(DemoReadOnly);
    const w = await ws();
    const person = await w.person("owner");
    const row = { id: randomUUID(), workspace_id: DEMO_WORKSPACE_ID, person_id: person, name: "x.pptx", content: "x", bytes: 1 };
    await expect(async () => db().from("own_powerpoints").insert(row).throwOnError()).rejects.toThrow(DemoReadOnly);
  });

  it("stores nothing that is too large, no .pptx or refused by the parser", async () => {
    const w = await ws();
    const me = w.actor(await w.person("owner"), "owner");
    for (const bad of [
      upload("a.pptx", new Uint8Array(OWN_POWERPOINT_LIMITS.bytes + 1)), upload("a.pptx", new Uint8Array(0)), upload("a.pptx", "text"),
      upload("a.ppt"), upload("a.pptx", new TextEncoder().encode("no zip")), upload("a.pptx", deck(textBox(2, paragraph(run("1"))), { extra: { "ppt/vbaProject.bin": "x" } })),
    ]) await expect(uploadOwnPowerpoint(me, bad)).rejects.toThrow(Refused);
    expect(await rows(w.id)).toEqual([]);
  });

  it("takes a file of the largest size", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    // Media does not compress: the deck is all but 10 MiB.
    const media = new Uint8Array(OWN_POWERPOINT_LIMITS.bytes - 100_000);
    for (let i = 0; i < media.length; i += 65_536) crypto.getRandomValues(media.subarray(i, i + 65_536));
    const big = deck(textBox(2, paragraph(run("1"))), { extra: { "ppt/media/photo.jpg": media } });
    const id = await uploadOwnPowerpoint(me, upload("Big.pptx", big));
    await replaceOwnPowerpoint(me, id, upload("Big.pptx", big));
    expect((await rows(w.id))[0].bytes).toBe(big.byteLength);
  }, 120_000);

  it("is one of at most 10 a person, also when two are sent together", async () => {
    const w = await ws();
    const person = await w.person("member");
    const me = w.actor(person, "member");
    await uploadOwnPowerpoint(me, upload());
    const filler = () => ({ id: randomUUID(), workspace_id: w.id, person_id: person, name: "x", content: "x", bytes: 1 });
    await db().from("own_powerpoints").insert(Array.from({ length: 9 }, filler)).throwOnError();
    await expect(uploadOwnPowerpoint(me, upload())).rejects.toThrow("Delete one first");
    await expect(async () => db().from("own_powerpoints").insert(filler()).throwOnError()).rejects.toMatchObject({ code: "ZF5P1" });
  });

  it("holds its slot until the row is written, and forgets old uploads", async () => {
    const w = await ws();
    const [a, b, c] = [w.actor(await w.person("member"), "member"), w.actor(await w.person("member"), "member"), w.actor(await w.person("member"), "member")];
    const sent = await Promise.allSettled([a, a, b, c].map((actor) => uploadOwnPowerpoint(actor, upload())));
    expect(sent.filter((r) => r.status === "fulfilled")).toHaveLength(OWN_POWERPOINT_LIMITS.atOnce);
    expect(await rows(w.id)).toHaveLength(OWN_POWERPOINT_LIMITS.atOnce);
    const uploads = new Map([["old", [1]], ["both", [1, 4_000_000]]]);
    forgetOldUploads(uploads, 5_000_000);
    expect([...uploads]).toEqual([["both", [4_000_000]]]);
  });

  it("has its bytes read only after who may, received apart from the slots for reading", async () => {
    const w = await ws();
    const member = async () => w.actor(await w.person("member"), "member");
    const me = await member();
    let read = 0;
    let arrive!: () => void;
    const slow = new Promise<void>((done) => { arrive = done; });
    const body = async () => { read++; await slow; return upload(); };
    const guest = w.actor(await w.person("guest"), "guest");
    await expect(uploadOwnPowerpoint(guest, body)).rejects.toThrow(Forbidden);
    await expect(replaceOwnPowerpoint(me, randomUUID(), body)).rejects.toThrow("not there");
    expect(read).toBe(0);
    const mine = expect(uploadOwnPowerpoint(me, body)).resolves.toBeTruthy();
    await vi.waitFor(() => expect(read).toBe(1));
    await expect(uploadOwnPowerpoint(me, body)).rejects.toThrow("still being sent");
    const others = [await member(), await member(), await member()].map((other) => uploadOwnPowerpoint(other, body));
    const settled = Promise.allSettled(others);
    await vi.waitFor(() => expect(read).toBe(OWN_POWERPOINT_LIMITS.receivingAtOnce));
    await expect(uploadOwnPowerpoint(await member(), body)).rejects.toThrow("taking in other files");
    expect(read).toBe(OWN_POWERPOINT_LIMITS.receivingAtOnce);
    // Four slow senders, and a file that is already here is still read: no slot for reading is held.
    await expect(uploadOwnPowerpoint(await member(), upload())).rejects.toThrow("taking in other files");
    const ready = await member();
    const stored = { id: randomUUID(), workspace_id: w.id, person_id: ready.personId, name: "x", content: Buffer.from(FILE).toString("base64"), bytes: FILE.byteLength };
    await db().from("own_powerpoints").insert(stored).throwOnError();
    await expect(listOwnPowerpointPlaces(ready, stored.id)).resolves.toHaveLength(1);
    arrive();
    await mine;
    await settled;
    // A body that fails to arrive gives its place back, and counts in the hour.
    for (let i = 1; i < OWN_POWERPOINT_LIMITS.uploadsPerHour; i++) await expect(uploadOwnPowerpoint(me, async () => { throw new Error("gone"); })).rejects.toThrow("gone");
    const before = read;
    await expect(uploadOwnPowerpoint(me, body)).rejects.toThrow("a lot of uploads");
    expect(read).toBe(before);
  });

  it("is sealed later by the Workspace Key job", async () => {
    const w = await ws();
    const me = w.actor(await w.person("owner"), "owner");
    delete process.env.ZIFFR_SECRETS_KEY;
    await uploadOwnPowerpoint(me, upload());
    expect(isSealed((await rows(w.id))[0].content)).toBe(false);
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 79).toString("base64");
    await reencryptionJob({ only: [w.id] });
    const [stored] = await rows(w.id);
    expect(isSealed(stored.content) && isSealed(stored.name)).toBe(true);
    expect((await listOwnPowerpoints(me))[0].name).toBe("Board.pptx");
  });

  it("goes with its uploader's membership", async () => {
    const w = await ws();
    const sara = await w.person("owner");
    const ben = await w.person("member");
    await uploadOwnPowerpoint(w.actor(ben, "member"), upload());
    await removeMember(w.actor(sara), ben, sara);
    expect(await rows(w.id)).toEqual([]);
  });
});
