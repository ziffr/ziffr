// Own PowerPoints (spec 0118, ticket 5; GLOSSARY: Own PowerPoint): the .pptx a person uploads for Ziffr to fill, kept with
// its file name, both sealed with the Workspace Key. Who may: an Owner, Admin or Member for their own files, never a Guest,
// an Access Key or the demo; uploading and replacing also need the Feature Access key `own_powerpoint`, deleting never does.
// Nobody else lists, replaces or deletes a file, an Owner included: every query names the Workspace AND the person, and a
// file of somebody else answers like one that does not exist. The upload is untrusted: size first, then openPptx in a
// worker with a time and a memory limit, before anything is stored. An upload keeps its slot until the row is written, since
// sealing and encoding copy the file several times over. Slots and the hourly number are per server process.
// A paid feature (Ziffr Business License, see ../../LICENSE): who may use it is Feature Access, in the open core.
import { randomUUID } from "node:crypto";
import { type Actor, can, Forbidden, Refused } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { assertFeature } from "@ziffr/core/feature-access";
import { checkPptxInWorker, PptxTooHeavy } from "@ziffr/core/pptx/in-worker";
import { PptxRefused } from "@ziffr/core/pptx/xml";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";

/** The limits of an Own PowerPoint. The number of files is enforced by the database too. */
export const OWN_POWERPOINT_LIMITS = { bytes: 20 * 1024 * 1024, files: 10, nameLength: 200, uploadsPerHour: 30, atOnce: 2 } as const;

const NOT_FOUND = "This file is not there any more.";

/** What a list shows of one file: never its content. */
export type OwnPowerpoint = { id: string; name: string; bytes: number; createdAt: string; updatedAt: string };

/** An upload as it came from a browser. */
export type OwnPowerpointUpload = { name: unknown; bytes: unknown };

/** Whether this person may keep Own PowerPoints here, plan aside. Whether their plan has it is Feature Access. */
export const mayHaveOwnPowerpoints = (actor: Actor): boolean => !(actor as { key?: unknown }).key && can(actor, "create");

function assertMay(actor: Actor): void {
  refuseInDemo(actor);
  if (!mayHaveOwnPowerpoints(actor)) throw new Forbidden();
}

function fileId(id: unknown): string {
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Refused(NOT_FOUND);
  return id;
}

/** The upload held to its shape, size first: nothing reads a file that is too large. */
function checked(upload: OwnPowerpointUpload): { name: string; bytes: Uint8Array } {
  const { name, bytes } = upload;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new Refused("Choose a .pptx file.");
  if (bytes.byteLength > OWN_POWERPOINT_LIMITS.bytes) throw new Refused("A PowerPoint file may be at most 20 MB.");
  if (typeof name !== "string") throw new Refused("Choose a .pptx file.");
  // The name only, without any folders or control characters a browser might send.
  const plain = (name.split(/[/\\]/).pop() ?? "").replace(/[\p{Cc}\p{Cs}\p{Cf}]/gu, "").trim();
  if (!/.\.pptx$/i.test(plain)) throw new Refused("Choose a .pptx file.");
  if (plain.length > OWN_POWERPOINT_LIMITS.nameLength) throw new Refused("The file's name is too long.");
  return { name: plain, bytes };
}

// One upload at a time per person, a few at once for the whole process, and a number per hour. Held in this process.
const busy = new Set<string>();
const recent = new Map<string, number[]>();

/** Forgets the uploads older than an hour, and everyone who has none left. */
export function forgetOldUploads(uploads: Map<string, number[]>, now: number): void {
  for (const [personId, times] of uploads) {
    const lastHour = times.filter((t) => t > now - 3_600_000);
    if (lastHour.length) uploads.set(personId, lastHour);
    else uploads.delete(personId);
  }
}

/** Runs one upload, from reading the file to writing its row, inside the limits above. */
async function inSlot<T>(personId: string, work: () => Promise<T>): Promise<T> {
  if (busy.has(personId)) throw new Refused("Your last file is still being read. Try again in a moment.");
  if (busy.size >= OWN_POWERPOINT_LIMITS.atOnce) throw new Refused("Ziffr is reading other files just now. Try again in a moment.");
  forgetOldUploads(recent, Date.now());
  const times = recent.get(personId) ?? [];
  if (times.length >= OWN_POWERPOINT_LIMITS.uploadsPerHour) throw new Refused("That is a lot of uploads. Try again in an hour.");
  recent.set(personId, [...times, Date.now()]);
  busy.add(personId);
  try {
    return await work();
  } finally {
    busy.delete(personId);
  }
}

async function check(bytes: Uint8Array): Promise<void> {
  try {
    await checkPptxInWorker(bytes);
  } catch (error) {
    if (error instanceof PptxRefused || error instanceof PptxTooHeavy) throw new Refused(error.message);
    throw error;
  }
}

/** The sealed columns of a checked upload, ready to write. */
async function row(actor: Actor, id: string, file: { name: string; bytes: Uint8Array }) {
  const sealed = await sealRow("own_powerpoints", actor.workspaceId, { id, name: file.name, content: Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength).toString("base64") });
  return { name: sealed.name as string, content: sealed.content as string, bytes: file.bytes.byteLength };
}

/** The person's own files in this Workspace, newest first. */
export async function listOwnPowerpoints(actor: Actor): Promise<OwnPowerpoint[]> {
  assertMay(actor);
  const { data, error } = await db().from("own_powerpoints").select("id, name, bytes, created_at, updated_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).order("created_at", { ascending: false });
  if (error) throw new Error("Your PowerPoint files could not be read.");
  const rows = await openRows("own_powerpoints", actor.workspaceId, data);
  return rows.map((r) => ({ id: r.id as string, name: (r.name as string | null) ?? "A PowerPoint", bytes: r.bytes as number, createdAt: r.created_at as string, updatedAt: r.updated_at as string }));
}

/** Keeps a new file of the person's own and answers its id. */
export async function uploadOwnPowerpoint(actor: Actor, upload: OwnPowerpointUpload): Promise<string> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  const file = checked(upload);
  const full = `You have ${OWN_POWERPOINT_LIMITS.files} PowerPoint files already. Delete one first.`;
  // Asked before the file is read; the database holds the number for uploads that arrive together.
  const { count, error: unread } = await db().from("own_powerpoints").select("id", { count: "exact", head: true }).eq("person_id", actor.personId);
  if (unread) throw new Error("Your PowerPoint files could not be read.");
  if ((count ?? 0) >= OWN_POWERPOINT_LIMITS.files) throw new Refused(full);
  return inSlot(actor.personId, async () => {
    await check(file.bytes);
    const id = randomUUID();
    const { error } = await db().from("own_powerpoints").insert({ id, workspace_id: actor.workspaceId, person_id: actor.personId, ...(await row(actor, id, file)) });
    if (error?.code === "ZF5P1") throw new Refused(full);
    if (error?.code === "ZF5P2") throw new Forbidden();
    if (error) {
      // The code only: the message could quote the row.
      console.error("An Own PowerPoint could not be kept:", error.code);
      throw new Error("The file could not be kept.");
    }
    // No file name and no other words of the file in the Audit Log.
    await audit(actor, { kind: "own_powerpoint.uploaded" });
    return id;
  });
}

/** Puts a new version in place of one of the person's files; no history is kept. */
export async function replaceOwnPowerpoint(actor: Actor, id: unknown, upload: OwnPowerpointUpload): Promise<void> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  const own = fileId(id);
  const file = checked(upload);
  const { data: there, error: unread } = await db().from("own_powerpoints").select("id")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", own).maybeSingle();
  if (unread) throw new Error("Your PowerPoint files could not be read.");
  if (!there) throw new Refused(NOT_FOUND);
  await inSlot(actor.personId, async () => {
    await check(file.bytes);
    const { data, error } = await db().from("own_powerpoints").update({ ...(await row(actor, own, file)), updated_at: new Date().toISOString() })
      .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", own).select("id");
    if (error) {
      // The code only: the message could quote the row.
      console.error("An Own PowerPoint could not be kept:", error.code);
      throw new Error("The file could not be kept.");
    }
    if (!data?.length) throw new Refused(NOT_FOUND);
    await audit(actor, { kind: "own_powerpoint.replaced" });
  });
}

/** Deletes one of the person's files at once. Needs no plan: taking something away is never held back. */
export async function deleteOwnPowerpoint(actor: Actor, id: unknown): Promise<void> {
  assertMay(actor);
  const { data, error } = await db().from("own_powerpoints").delete()
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", fileId(id)).select("id");
  if (error) throw new Error("The file could not be deleted.");
  if (!data?.length) throw new Refused(NOT_FOUND);
  await audit(actor, { kind: "own_powerpoint.deleted" });
}
