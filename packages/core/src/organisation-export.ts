// Organisation Export (GLOSSARY: Organisation Export; spec 0111, ticket 5): an Organisation's move as ONE download, a tar
// archive with a Workspace Export for each Workspace (workspaces/<file>.jsonl.gz) and a manifest (manifest.json) written LAST.
// The manifest is last because it carries each file's size and digest, which are known only once the file is made; a
// download that was cut off therefore has no manifest and is refused by the import. Each file is made one at a time by the
// existing `exportWorkspace`, as the exporting person, so it holds what that person may see and no more: there is no
// other way into a Workspace's content here (no service-role read for content). Only a person who is an Organisation
// Admin AND an Owner of every Workspace in the Organisation may do it (an Organisation Admin sees no Metric); if nobody
// is, it is refused and names the Workspaces without such an Owner. Memory: one file is spooled to a temporary folder
// (0700, swept like the Workspace Export's) while it is hashed, sent, and deleted before the next one starts.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finished } from "node:stream/promises";
import { checkOrganisationExportManifest, ORGANISATION_EXPORT_FORMAT, ORGANISATION_EXPORT_MAX_WORKSPACES, ORGANISATION_EXPORT_MAX_FILE_BYTES, type OrganisationExportManifest, type OrganisationExportWorkspace } from "@ziffr/pack";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { organisationActor, organisationOfWorkspace } from "./organisations";
import { exportWorkspace, lastSignIn, previewWorkspaceExport, SIGN_IN_WINDOW_MS, SignInTooOld, type ExportPreview } from "./workspace-export";
import { sweepSpools, STREAM_MAX_MS, WorkspaceExportBusy } from "./workspace-export-file";

/** The export is refused because some Workspaces have nobody who is both an Organisation Admin and their Owner: it names them. */
export class OrganisationExportRefused extends Forbidden {
  constructor(readonly lacking: string[], message: string) {
    super(message);
    this.name = "OrganisationExportRefused";
  }
}

/** One Workspace of the Organisation, with the person's Owner role in it or none. */
type Row = { id: string; name: string; owner: boolean };

/** The Organisation's Workspaces, oldest first, and whether the person is their Owner (their membership as it is now). */
async function workspacesWithOwner(personId: string, organisationId: string): Promise<Row[]> {
  const { data, error } = await db().from("workspaces").select("id, name").eq("organisation_id", organisationId).order("created_at");
  if (error) throw new Error("The Workspaces could not be read.");
  const ids = (data ?? []).map((w) => w.id as string);
  if (!ids.length) return [];
  const { data: m, error: e2 } = await db().from("memberships").select("workspace_id, role").eq("user_id", personId).in("workspace_id", ids);
  if (e2) throw new Error("The Workspaces could not be read.");
  const owns = new Set((m ?? []).filter((r) => r.role === "owner").map((r) => r.workspace_id as string));
  return (data ?? []).map((w) => ({ id: w.id as string, name: w.name as string, owner: owns.has(w.id as string) }));
}

const refusal = (names: string[]) => new OrganisationExportRefused(names, `An Organisation Export needs one person who is an Organisation Admin and an Owner of every Workspace in it. Nobody can export yet because you are not an Owner of: ${names.join(", ")}. Ask an Owner of each to make you one, then try again.`);

/** What the Organisation Export page shows an Organisation Admin: the Organisation, how many Workspaces, and the ones they are not Owner of. Null for anyone who is not an Admin of this Workspace's Organisation. */
export async function organisationExportState(actor: Actor, options: { sessionStartedAt?: Date | null } = {}): Promise<{ organisationName: string; workspaces: number; lacking: string[]; signedInRecently: boolean } | null> {
  if (actor.role === "guest" || (actor as { key?: unknown }).key) return null;
  const org = await organisationOfWorkspace(actor);
  try {
    await organisationActor(actor, org.id);
  } catch (e) {
    if (e instanceof Forbidden) return null;
    throw e;
  }
  const rows = await workspacesWithOwner(actor.personId, org.id);
  const recent = (at: Date | null | undefined) => Boolean(at) && Date.now() - at!.getTime() <= SIGN_IN_WINDOW_MS;
  return { organisationName: org.name, workspaces: rows.length, lacking: rows.filter((r) => !r.owner).map((r) => r.name), signedInRecently: recent(await lastSignIn(actor.personId)) && (options.sessionStartedAt === undefined || recent(options.sessionStartedAt)) };
}

/** A name for a file: the Workspace's number and up to four plain ASCII words of its name (30 letters at most), never the name itself; it always fits the manifest's file pattern, and is the number alone when the name has no such word. */
function fileName(index: number, name: string): string {
  const words = name.normalize("NFKD").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const kept: string[] = [];
  let used = 0;
  for (const w of words.slice(0, 4)) {
    const part = w.slice(0, Math.max(0, 30 - used));
    if (!part) break;
    kept.push(part);
    used += part.length;
  }
  return `${String(index + 1).padStart(2, "0")}${kept.map((w) => `-${w}`).join("")}.jsonl.gz`;
}

/** A name the manifest accepts: no control character or angle bracket, 80 characters at most, never empty (else the fallback). */
function manifestName(name: string, fallback: string): string {
  const plain = [...name.replace(/[\u0000-\u001f\u007f<>]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, 80).join("").trim();
  return plain || fallback;
}

/** The kinds of thing a Workspace file can leave out, as the manifest says them: a fixed list, so no text from data reaches it. */
const LEFT_OUT_KINDS = new Set(["Actions", "Alerts", "Contacts", "Dashboard", "Deck", "Metric", "Metrics", "Person", "Set ups from Starter Kits", "Shares", "Snapshots", "Submitters", "Tag", "Tags", "Theme", "Threads", "Value Notes", "Workflow", "Workspace"]);
/** The one reason the manifest gives for anything left out: the Workspace Export page says which and why, by name, to the person who exports. */
const LEFT_OUT_WHY = "Left out of this file; the Workspace Export page of that Workspace says which and why.";

/** Counts what was left out by kind only: a fixed kind and a fixed reason, never a name or a reason written from data. */
function leftOutByKind(items: ExportPreview["leftOut"]): OrganisationExportWorkspace["leftOut"] {
  const grouped = new Map<string, number>();
  for (const l of items) {
    const what = LEFT_OUT_KINDS.has(l.what) ? l.what : "Other";
    grouped.set(what, (grouped.get(what) ?? 0) + 1);
  }
  return [...grouped].slice(0, 50).map(([what, count]) => ({ what, why: LEFT_OUT_WHY, count }));
}

/** An Organisation Export is running for these Organisations on this server: one each, so one cannot use up the disk of the others. */
const runningOrganisations = new Set<string>();
/** The refusal when an Organisation already has an export running. */
class OrganisationExportBusy extends WorkspaceExportBusy {
  constructor() {
    super();
    this.message = "An export of this Organisation is already running; try again in a few minutes.";
  }
}

/** The 512-byte header of one tar entry (ustar), for a plain file named by this module: never a name from outside. Exported for the tests that build archives. */
export function tarHeader(name: string, size: number, mtime: Date): Buffer {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, "ascii");
  h.write("0000600\0", 100, "ascii");
  h.write("0000000\0", 108, "ascii");
  h.write("0000000\0", 116, "ascii");
  h.write(`${size.toString(8).padStart(11, "0")}\0`, 124, "ascii");
  h.write(`${Math.floor(mtime.getTime() / 1000).toString(8).padStart(11, "0")}\0`, 136, "ascii");
  h.write("        ", 148, "ascii");
  h.write("0", 156, "ascii");
  h.write("ustar\0", 257, "ascii");
  h.write("00", 263, "ascii");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, "ascii");
  return h;
}
/** The zero padding that ends a tar entry's data. */
export const pad = (size: number) => Buffer.alloc((512 - (size % 512)) % 512);

/** An Organisation Export being downloaded: its file's name, the Workspaces it will hold (counts and what is left out, known before it starts) and the archive as a stream. */
export type OrganisationExportDownload = { filename: string; stream: AsyncGenerator<Uint8Array>; workspaces: { name: string; counts: ExportPreview["counts"]; leftOut: ExportPreview["leftOut"] }[] };

/**
 * Starts an Organisation Export for a person: they must be an Admin of the Organisation and an Owner of every Workspace in it (else
 * `OrganisationExportRefused` names the Workspaces they are not Owner of, and nothing is made), and have signed in within the last 10
 * minutes (else `SignInTooOld`). Everything is checked before the first byte; then each Workspace's file is made by the Workspace
 * Export as that person, one after the other, and the manifest follows the last. Not stored: temporary files go as each is sent.
 * `now` fixes the moment the sign-in is judged at, so a long export is not cut off by its own length.
 */
export async function exportOrganisation(person: { personId: string; viaKey?: true; key?: unknown }, organisationId: string, options: { now?: Date; sessionStartedAt?: Date | null; signal?: AbortSignal } = {}): Promise<OrganisationExportDownload> {
  // Only the signed-in person themselves: a caller reached through an Access Key, Token or View Link must not get round its key's limits.
  if (person.viaKey || person.key) throw new Forbidden("An Organisation Export is for a signed-in person, not for a key.");
  const org = await organisationActor(person, organisationId);
  const { data: o } = await db().from("organisations").select("name").eq("id", organisationId).single();
  const rows = await workspacesWithOwner(person.personId, org.organisationId);
  if (!rows.length) throw new Error("The Organisation has no Workspace.");
  if (rows.length > ORGANISATION_EXPORT_MAX_WORKSPACES) throw new Error(`An Organisation Export holds at most ${ORGANISATION_EXPORT_MAX_WORKSPACES} Workspaces.`);
  const lacking = rows.filter((r) => !r.owner).map((r) => r.name);
  if (lacking.length) throw refusal(lacking);
  const now = options.now ?? new Date();
  const recent = (at: Date | null | undefined) => Boolean(at) && now.getTime() - at!.getTime() <= SIGN_IN_WINDOW_MS;
  if (!recent(await lastSignIn(person.personId)) || (options.sessionStartedAt !== undefined && !recent(options.sessionStartedAt))) throw new SignInTooOld();
  // Each Workspace is asked as its Owner BEFORE the first byte: one the Workspace Export refuses to this person (a demo, a made-up person) refuses all.
  const actors: Actor[] = rows.map((r) => ({ personId: person.personId, workspaceId: r.id, role: "owner" }));
  const previews: ExportPreview[] = [];
  const refused: string[] = [];
  for (const [i, a] of actors.entries()) {
    try {
      previews.push(await previewWorkspaceExport(a));
    } catch (e) {
      if (!(e instanceof Forbidden)) throw e;
      refused.push(rows[i].name);
    }
  }
  if (refused.length) throw refusal(refused);
  const files = rows.map((r, i) => fileName(i, r.name));
  const organisationName = manifestName((o?.name as string) ?? "", "Organisation");
  // The manifest is checked as it will look BEFORE the first byte (sizes and digests stand in), so a name or a file name it would refuse never costs a long export.
  const draft = (workspaces: OrganisationExportWorkspace[]): OrganisationExportManifest => ({ format: ORGANISATION_EXPORT_FORMAT, exportedAt: now.toISOString(), organisation: { name: organisationName }, partial: workspaces.some((w) => w.partial), workspaces });
  const stand = rows.map((r, i): OrganisationExportWorkspace => { const leftOut = leftOutByKind(previews[i].leftOut); return { label: `w${i + 1}`, name: manifestName(r.name, `Workspace ${i + 1}`), file: files[i], size: 1, digest: `sha256:${"0".repeat(64)}`, partial: leftOut.length > 0, counts: previews[i].counts, leftOut }; });
  if (!checkOrganisationExportManifest(draft(stand)).ok) throw new Error("The Organisation Export could not be made: its list of files did not pass its own check.");

  async function* archive(): AsyncGenerator<Uint8Array> {
    await sweepSpools();
    // The same name pattern as the Workspace Export's spool, so a folder a crash left behind is swept by the same sweep.
    const dir = await mkdtemp(join(tmpdir(), "ziffr-export-"));
    // One at a time for each Organisation (checked and taken with no wait between), cut off after the longest time a Workspace download may take.
    if (runningOrganisations.has(organisationId)) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      throw new OrganisationExportBusy();
    }
    runningOrganisations.add(organisationId);
    const made: OrganisationExportWorkspace[] = [];
    const deadline = Date.now() + STREAM_MAX_MS;
    // A reader that stops reading would hold the folder: at the deadline it is deleted whatever the generator waits for.
    const cutter = setTimeout(() => void rm(dir, { recursive: true, force: true }).catch(() => {}), STREAM_MAX_MS);
    cutter.unref?.();
    const late = () => { if (Date.now() > deadline) throw new Error("The download took too long and was cut off. Start it again."); };
    try {
      for (const [i, a] of actors.entries()) {
        if (options.signal?.aborted) throw new Error("The download was closed before the files were ready.");
        late();
        const file = await exportWorkspace(a, { now, sessionStartedAt: options.sessionStartedAt, signal: options.signal });
        const path = join(dir, "file");
        const out = createWriteStream(path, { flags: "w", mode: 0o600 });
        const hash = createHash("sha256");
        let size = 0;
        try {
          for await (const chunk of file.stream) {
            size += chunk.byteLength;
            // The Workspace Export keeps to this itself; checked again because the manifest's checks assume it.
            if (size > ORGANISATION_EXPORT_MAX_FILE_BYTES) throw new Error("A Workspace file would be larger than an Installation reads.");
            hash.update(chunk);
            if (!out.write(chunk)) await new Promise<void>((res) => out.once("drain", res));
          }
          out.end();
          await finished(out);
        } catch (e) {
          out.destroy();
          throw e;
        }
        yield tarHeader(`workspaces/${files[i]}`, size, now);
        for await (const chunk of createReadStream(path)) { late(); yield chunk as Uint8Array; }
        yield pad(size);
        await rm(path, { force: true });
        made.push({ ...stand[i], size, digest: `sha256:${hash.digest("hex")}` });
      }
      const manifest = draft(made);
      if (!checkOrganisationExportManifest(manifest).ok) throw new Error("The Organisation Export could not be made: its list of files did not pass its own check.");
      const body = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
      yield tarHeader("manifest.json", body.byteLength, now);
      yield body;
      yield pad(body.byteLength);
      yield Buffer.alloc(1024);
    } finally {
      clearTimeout(cutter);
      runningOrganisations.delete(organisationId);
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
  return { filename: `ziffr-organisation-${now.toISOString().slice(0, 10)}.tar`, stream: archive(), workspaces: rows.map((r, i) => ({ name: r.name, counts: previews[i].counts, leftOut: previews[i].leftOut })) };
}
