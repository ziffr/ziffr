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
import { ORGANISATION_EXPORT_FORMAT, ORGANISATION_EXPORT_MAX_WORKSPACES, ORGANISATION_EXPORT_MAX_FILE_BYTES, type OrganisationExportManifest, type OrganisationExportWorkspace } from "@ziffr/pack";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { organisationActor, organisationOfWorkspace } from "./organisations";
import { exportWorkspace, lastSignIn, previewWorkspaceExport, SIGN_IN_WINDOW_MS, SignInTooOld, type ExportPreview } from "./workspace-export";
import { sweepSpools } from "./workspace-export-file";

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

/** A name for a file: the Workspace's number and its name as plain lower-case letters and digits, never the name itself. */
function fileName(index: number, name: string): string {
  const slug = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
  return `${String(index + 1).padStart(2, "0")}${slug ? `-${slug}` : ""}.jsonl.gz`;
}

/** The 512-byte header of one tar entry (ustar), for a plain file named by this module: never a name from outside. */
function tarHeader(name: string, size: number, mtime: Date): Buffer {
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
const pad = (size: number) => Buffer.alloc((512 - (size % 512)) % 512);

/** An Organisation Export being downloaded: its file's name, the Workspaces it will hold (counts and what is left out, known before it starts) and the archive as a stream. */
export type OrganisationExportDownload = { filename: string; stream: AsyncGenerator<Uint8Array>; workspaces: { name: string; counts: ExportPreview["counts"]; leftOut: ExportPreview["leftOut"] }[] };

/**
 * Starts an Organisation Export for a person: they must be an Admin of the Organisation and an Owner of every Workspace in it (else
 * `OrganisationExportRefused` names the Workspaces they are not Owner of, and nothing is made), and have signed in within the last 10
 * minutes (else `SignInTooOld`). Everything is checked before the first byte; then each Workspace's file is made by the Workspace
 * Export as that person, one after the other, and the manifest follows the last. Not stored: temporary files go as each is sent.
 * `now` fixes the moment the sign-in is judged at, so a long export is not cut off by its own length.
 */
export async function exportOrganisation(person: { personId: string }, organisationId: string, options: { now?: Date; sessionStartedAt?: Date | null; signal?: AbortSignal } = {}): Promise<OrganisationExportDownload> {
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

  async function* archive(): AsyncGenerator<Uint8Array> {
    await sweepSpools();
    // The same name pattern as the Workspace Export's spool, so a folder a crash left behind is swept by the same sweep.
    const dir = await mkdtemp(join(tmpdir(), "ziffr-export-"));
    const made: OrganisationExportWorkspace[] = [];
    try {
      for (const [i, a] of actors.entries()) {
        if (options.signal?.aborted) throw new Error("The download was closed before the files were ready.");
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
        for await (const chunk of createReadStream(path)) yield chunk as Uint8Array;
        yield pad(size);
        await rm(path, { force: true });
        // What was left out is said by kind and reason with a number, never by name.
        const grouped = new Map<string, { what: string; why: string; count: number }>();
        for (const l of previews[i].leftOut) {
          const key = `${l.what}\u0000${l.why}`;
          const g = grouped.get(key) ?? { what: l.what, why: l.why, count: 0 };
          g.count++;
          grouped.set(key, g);
        }
        const leftOut = [...grouped.values()].slice(0, 50);
        made.push({ label: `w${i + 1}`, name: rows[i].name, file: files[i], size, digest: `sha256:${hash.digest("hex")}`, partial: leftOut.length > 0, counts: previews[i].counts, leftOut });
      }
      const manifest: OrganisationExportManifest = { format: ORGANISATION_EXPORT_FORMAT, exportedAt: now.toISOString(), organisation: { name: (o?.name as string) ?? "Organisation" }, partial: made.some((w) => w.partial), workspaces: made };
      const body = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
      yield tarHeader("manifest.json", body.byteLength, now);
      yield body;
      yield pad(body.byteLength);
      yield Buffer.alloc(1024);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
  return { filename: `ziffr-organisation-${now.toISOString().slice(0, 10)}.tar`, stream: archive(), workspaces: rows.map((r, i) => ({ name: r.name, counts: previews[i].counts, leftOut: previews[i].leftOut })) };
}
