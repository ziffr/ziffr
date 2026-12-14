// The limits on reading Own PowerPoint files (spec 0118; GLOSSARY: Own PowerPoint): one at a time per person, a few at
// once for the whole process, and a number per hour for uploads and for reads (listing and filling). Receiving an upload's
// bytes has places of its own, so a slow sender never holds one of the places for reading files. Per server process.
import { Refused } from "@ziffr/core/actor";

const busy = new Set<string>();
const sending = new Set<string>();
const recent = { upload: new Map<string, number[]>(), read: new Map<string, number[]>() };

/** Forgets what is older than an hour, and everyone who has nothing left. */
export function forgetOldUploads(uploads: Map<string, number[]>, now: number): void {
  for (const [personId, times] of uploads) {
    const lastHour = times.filter((t) => t > now - 3_600_000);
    if (lastHour.length) uploads.set(personId, lastHour);
    else uploads.delete(personId);
  }
}

type Limits = { atOnce: number; receivingAtOnce: number; uploadsPerHour: number; readsPerHour: number };

/** Refuses while this person or the process has no place for reading a file. */
function assertFree(personId: string, limits: Limits): void {
  if (busy.has(personId)) throw new Refused("Your last file is still being read. Try again in a moment.");
  if (busy.size >= limits.atOnce) throw new Refused("Ziffr is reading other files just now. Try again in a moment.");
}

/** Counts one use in the hour, or refuses when there were too many. */
function count(personId: string, kind: "upload" | "read", limits: Limits): void {
  const uses = recent[kind];
  forgetOldUploads(uses, Date.now());
  const times = uses.get(personId) ?? [];
  if (times.length >= (kind === "upload" ? limits.uploadsPerHour : limits.readsPerHour)) throw new Refused(kind === "upload" ? "That is a lot of uploads. Try again in an hour." : "That is a lot of reading of files. Try again in an hour.");
  uses.set(personId, [...times, Date.now()]);
}

/** Takes in one upload's bytes: one at a time per person, a few at once for the process, counted in the hour's uploads.
 * Nothing is asked for while the person or the process could not read the file anyway. */
export async function receiving<T>(personId: string, limits: Limits, read: () => Promise<T>): Promise<T> {
  if (sending.has(personId)) throw new Refused("Your last file is still being sent. Try again in a moment.");
  assertFree(personId, limits);
  if (sending.size >= limits.receivingAtOnce) throw new Refused("Ziffr is taking in other files just now. Try again in a moment.");
  count(personId, "upload", limits);
  sending.add(personId);
  try {
    return await read();
  } finally {
    sending.delete(personId);
  }
}

/** Runs one reading of a file inside the limits above. An upload was counted when its bytes were received. */
export async function inSlot<T>(personId: string, kind: "upload" | "read", limits: Limits, work: () => Promise<T>): Promise<T> {
  assertFree(personId, limits);
  if (kind === "read") count(personId, "read", limits);
  busy.add(personId);
  try {
    return await work();
  } finally {
    busy.delete(personId);
  }
}
