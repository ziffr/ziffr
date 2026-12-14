// The limits on reading Own PowerPoint files (spec 0118; GLOSSARY: Own PowerPoint): one at a time per person, a few at
// once for the whole process, and a number per hour for uploads and for reads (listing and filling). Per server process.
import { Refused } from "@ziffr/core/actor";

const busy = new Set<string>();
const recent = { upload: new Map<string, number[]>(), read: new Map<string, number[]>() };

/** Forgets what is older than an hour, and everyone who has nothing left. */
export function forgetOldUploads(uploads: Map<string, number[]>, now: number): void {
  for (const [personId, times] of uploads) {
    const lastHour = times.filter((t) => t > now - 3_600_000);
    if (lastHour.length) uploads.set(personId, lastHour);
    else uploads.delete(personId);
  }
}

/** Runs one upload or read inside the limits above. */
export async function inSlot<T>(personId: string, kind: "upload" | "read", limits: { atOnce: number; uploadsPerHour: number; readsPerHour: number }, work: () => Promise<T>): Promise<T> {
  if (busy.has(personId)) throw new Refused("Your last file is still being read. Try again in a moment.");
  if (busy.size >= limits.atOnce) throw new Refused("Ziffr is reading other files just now. Try again in a moment.");
  const uses = recent[kind];
  forgetOldUploads(uses, Date.now());
  const times = uses.get(personId) ?? [];
  if (times.length >= (kind === "upload" ? limits.uploadsPerHour : limits.readsPerHour)) throw new Refused(kind === "upload" ? "That is a lot of uploads. Try again in an hour." : "That is a lot of reading of files. Try again in an hour.");
  uses.set(personId, [...times, Date.now()]);
  busy.add(personId);
  try {
    return await work();
  } finally {
    busy.delete(personId);
  }
}
