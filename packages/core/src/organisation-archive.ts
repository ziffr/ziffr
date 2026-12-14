// Reading an Organisation Export archive (GLOSSARY: Organisation Export; spec 0111, ticket 6): the tar a person hands to the
// Organisation import is untrusted input, so it is read here with a strict reader and nothing else ever opens it. Only two kinds of
// entry exist: `workspaces/<file>.jsonl.gz` (the name pattern of the manifest) and `manifest.json`, LAST. Anything else (a path with
// `..`, an absolute name, a link, a directory, an extended header, a name twice, an entry after the manifest, a Workspace the
// manifest does not list) refuses the whole archive. Memory is bounded: a file is streamed in 64 KB pieces into a private folder
// (0700, files 0600) and hashed on the way; the folder is the caller's to delete. A file's name on disk is its position, never its entry name.
import { createHash } from "node:crypto";
import { mkdtemp, open, type FileHandle } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { join } from "node:path";
import { checkOrganisationExportManifest, ORGANISATION_EXPORT_FILE, ORGANISATION_EXPORT_MAX_FILE_BYTES, ORGANISATION_EXPORT_MAX_WORKSPACES, type OrganisationExportManifest } from "@ziffr/pack";

/** The largest manifest read: 200 Workspaces with their counts and what was left out fit in far less. */
export const ARCHIVE_MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
/** The most an archive may hold in all (every Workspace file together), so a hostile one cannot fill the disk. */
export const ARCHIVE_MAX_TOTAL_BYTES = 10 * 1024 ** 3;

/** A problem with the archive itself, in words for the person. */
export class ArchiveProblem extends Error {
  constructor(message: string) { super(message); this.name = "ArchiveProblem"; }
}

/** The Workspace files of an archive, checked against its manifest and kept in a private folder. */
export type ReadArchive = { manifest: OrganisationExportManifest; files: { label: string; path: string; size: number }[] };

const bad = (why: string): never => { throw new ArchiveProblem(`This is not an Organisation Export that Ziffr can read: ${why} Nothing was imported.`); };

/** The 512-byte header's text field, up to its first NUL, ASCII only. */
function field(h: Buffer, from: number, to: number): string {
  const end = h.indexOf(0, from);
  const stop = end === -1 || end > to ? to : end;
  for (let i = from; i < stop; i++) if (h[i] < 0x20 || h[i] > 0x7e) return bad("an entry has an unreadable name.");
  return h.toString("ascii", from, stop);
}

/** Reads exactly `n` bytes at `at`, or says the archive was cut short. */
async function readAt(fh: FileHandle, buf: Buffer, n: number, at: number): Promise<void> {
  let got = 0;
  while (got < n) {
    const { bytesRead } = await fh.read(buf, got, n - got, at + got);
    if (bytesRead === 0) return bad("the archive ends before its last file does.");
    got += bytesRead;
  }
}

/**
 * Reads the archive at `path`: checks every header, streams each Workspace file into a new private folder under `parent` while hashing it,
 * reads the manifest (last), checks it with `checkOrganisationExportManifest`, and checks that every file in it is in the archive with
 * the size and digest it names and that the archive holds nothing the manifest does not list. Throws `ArchiveProblem`; the caller
 * deletes `dir` (returned also on a problem, through `onDir`) in a `finally`.
 */
export async function readOrganisationArchive(path: string, parent: string, onDir: (dir: string) => void, limits: { maxTotalBytes?: number; maxFileBytes?: number } = {}): Promise<ReadArchive> {
  const maxTotal = limits.maxTotalBytes ?? ARCHIVE_MAX_TOTAL_BYTES;
  const maxFile = limits.maxFileBytes ?? ORGANISATION_EXPORT_MAX_FILE_BYTES;
  const dir = await mkdtemp(join(parent, "ziffr-orgimport-"));
  onDir(dir);
  const fh = await open(path, "r");
  try {
    const found = new Map<string, { path: string; size: number; digest: string }>();
    let manifestText: string | null = null;
    let at = 0;
    let total = 0;
    let entries = 0;
    const head = Buffer.alloc(512);
    const piece = Buffer.alloc(64 * 1024);
    for (;;) {
      await readAt(fh, head, 512, at).catch(() => bad("the archive ends in the middle of an entry."));
      at += 512;
      if (head.every((b) => b === 0)) break;
      if (manifestText !== null) return bad("something follows the manifest, which must be the last entry.");
      if (++entries > ORGANISATION_EXPORT_MAX_WORKSPACES + 1) return bad("it holds more entries than an Organisation Export can.");
      // The checksum, with its own field read as blanks.
      const sum = [...head].reduce((s, b, i) => s + (i >= 148 && i < 156 ? 0x20 : b), 0);
      const stated = head.toString("ascii", 148, 156).replace(/[\0 ]+$/g, "").trim();
      if (!/^[0-7]{1,7}$/.test(stated) || parseInt(stated, 8) !== sum) return bad("an entry's header is damaged.");
      if (head.toString("ascii", 257, 262) !== "ustar") return bad("it is not a plain tar archive.");
      if (!head.subarray(345, 500).every((b) => b === 0)) return bad("an entry has a long path, which no Organisation Export has.");
      const type = head[156];
      if (type !== 0x30 && type !== 0) return bad("it holds an entry that is not a plain file.");
      const name = field(head, 0, 100);
      const sizeText = head.toString("ascii", 124, 136).replace(/[\0 ]+$/g, "");
      if (!/^[0-7]{1,11}$/.test(sizeText)) return bad("an entry has an unreadable size.");
      const size = parseInt(sizeText, 8);
      const isManifest = name === "manifest.json";
      const wf = name.startsWith("workspaces/") ? name.slice("workspaces/".length) : null;
      if (!isManifest && !(wf !== null && ORGANISATION_EXPORT_FILE.test(wf))) return bad("it holds a file that is not part of the format.");
      if (found.has(name)) return bad("a file is in it twice.");
      if (size > (isManifest ? ARCHIVE_MAX_MANIFEST_BYTES : maxFile)) return bad("a file is larger than an Installation reads.");
      total += size;
      if (total > maxTotal) return bad("it is larger than an Installation reads.");
      const padded = Math.ceil(size / 512) * 512;
      if (isManifest) {
        const body = Buffer.alloc(size);
        await readAt(fh, body, size, at);
        manifestText = body.toString("utf8");
        found.set(name, { path: "", size, digest: "" });
      } else {
        const file = join(dir, String(found.size));
        const out = createWriteStream(file, { flags: "wx", mode: 0o600 });
        const hash = createHash("sha256");
        try {
          for (let done = 0; done < size; ) {
            const n = Math.min(piece.length, size - done);
            await readAt(fh, piece, n, at + done);
            hash.update(piece.subarray(0, n));
            if (!out.write(Buffer.from(piece.subarray(0, n)))) await new Promise<void>((res) => out.once("drain", res));
            done += n;
          }
          await new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())));
        } catch (e) {
          out.destroy();
          throw e;
        }
        found.set(name, { path: file, size, digest: `sha256:${hash.digest("hex")}` });
      }
      at += padded;
    }
    if (manifestText === null) return bad("it has no manifest (a download that was cut off has none).");
    let parsed: unknown;
    try { parsed = JSON.parse(manifestText); } catch { return bad("its manifest is not readable."); }
    const checked = checkOrganisationExportManifest(parsed);
    if (!checked.ok) return bad(`its manifest does not pass the check (${checked.problems.slice(0, 3).join(" ")}).`);
    const manifest = checked.manifest;
    const listed = new Set(manifest.workspaces.map((w) => `workspaces/${w.file}`));
    for (const name of found.keys()) if (name !== "manifest.json" && !listed.has(name)) return bad("it holds a Workspace file the manifest does not list.");
    const files = manifest.workspaces.map((w) => {
      const f = found.get(`workspaces/${w.file}`);
      if (!f) return bad("a Workspace file the manifest lists is missing.");
      if (f!.size !== w.size || f!.digest !== w.digest) return bad("a Workspace file does not match the size and digest its manifest names (it was changed or damaged).");
      return { label: w.label, path: f!.path, size: f!.size };
    });
    return { manifest, files };
  } finally {
    await fh.close();
  }
}
