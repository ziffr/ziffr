// Fetching Export Runs through the API (GLOSSARY: Scheduled Export, Export Run, Access Key; spec 0132, ticket #3517).
// SECURITY: only a key with exports:read, only the ONE Scheduled Export it names, only while its creator is an Owner or Admin
// of the Workspace (read at every call) and the export exists in that Workspace. Another export, another Workspace, a missing
// id, an expired or withdrawn run: the same plain Forbidden (the API's 404), so a refusal names nothing. Every file handed out
// is written in the Audit Log first and checked again (openExportRunFile).
import { assertScope, creatorOf, Forbidden, type Actor, type KeyActor } from "./actor";
import { auditOrRefuse } from "./audit-log";
import { db } from "./db";
import { EXPORT_RUNS_SHOWN, openExportRunFile } from "./export-runs";
import { storedScheduledExports } from "./scheduled-exports";
import { openRows } from "./sealed-columns";

const UNREAD = "The export could not be read.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The largest run number a path or query may name (a Postgres integer). */
const MAX_NUMBER = 2147483647;

/** A run a program may fetch: facts and file list, no Metric's name and no value. */
export type ApiExportRun = {
  number: number; format: "csv" | "json"; createdAt: string; finishedAt: string | null; expiresAt: string;
  rows: number | null; metrics: number | null; leftOut: number | null; size: number | null;
  files: { name: string; rows: number; size: number; sha256: string }[];
};

type Row = Record<string, unknown>;

const toApiRun = (r: Row): ApiExportRun => ({
  number: r.number as number, format: r.format as "csv" | "json", createdAt: r.created_at as string,
  finishedAt: (r.finished_at as string | null) ?? null, expiresAt: r.expires_at as string,
  rows: (r.row_count as number | null) ?? null, metrics: (r.metric_count as number | null) ?? null,
  leftOut: (r.left_out_count as number | null) ?? null, size: r.size_bytes === null ? null : Number(r.size_bytes),
  files: (r.files as ApiExportRun["files"] | null) ?? [],
});

/** The one gate: the key's scope, its creator's role now, the export it names, and that export in this Workspace. */
async function gate(actor: Actor | KeyActor, exportId: unknown): Promise<{ keyId: number; exportId: string; name: string }> {
  if (!actor.key) throw new Forbidden();
  assertScope(actor, "exports:read");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden();
  if (typeof exportId !== "string" || !UUID.test(exportId)) throw new Forbidden();
  const keyId = Number(actor.key.id);
  const { data, error } = await db().from("access_keys").select("export_id").eq("id", keyId).eq("workspace_id", actor.workspaceId).is("revoked_at", null).maybeSingle();
  if (error) throw new Error(UNREAD);
  if (!data?.export_id || data.export_id !== exportId.toLowerCase()) throw new Forbidden();
  const [found] = await storedScheduledExports(actor.workspaceId, data.export_id);
  if (!found) throw new Forbidden();
  return { keyId, exportId: found.id, name: found.name };
}

/** Ready runs of the export whose files are still there and not past their time. */
const fetchable = (ws: string, exportId: string) =>
  db().from("export_runs").select("*").eq("workspace_id", ws).eq("export_id", exportId).eq("status", "ready").is("files_deleted_at", null).gt("expires_at", new Date().toISOString());

/** The runs a key may fetch now, oldest first, only those after run number `after`. */
export async function apiListExportRuns(actor: Actor | KeyActor, exportId: string, after = 0): Promise<ApiExportRun[]> {
  const g = await gate(actor, exportId);
  if (!Number.isInteger(after) || after < 0 || after > MAX_NUMBER) throw new Forbidden();
  const { data, error } = await fetchable(actor.workspaceId, g.exportId).gt("number", after).order("number").limit(EXPORT_RUNS_SHOWN);
  if (error) throw new Error(UNREAD);
  return (data ?? []).map(toApiRun);
}

/** The newest run a key may fetch now. */
export async function apiLatestExportRun(actor: Actor | KeyActor, exportId: string): Promise<ApiExportRun> {
  const g = await gate(actor, exportId);
  const { data, error } = await fetchable(actor.workspaceId, g.exportId).order("number", { ascending: false }).limit(1);
  if (error) throw new Error(UNREAD);
  if (!data?.length) throw new Forbidden();
  return toApiRun(data[0]);
}

/** Whether every file of the run has been handed to a key. Read from the Audit Log, written before each file is handed over,
 * so of two fetches at once at least one sees both. Only file names leave the log's details. */
async function allFilesRead(ws: string, exportId: string, number: number, since: string, names: string[]): Promise<boolean> {
  const { data, error } = await db().from("audit_events").select("id, details").eq("workspace_id", ws).eq("kind", "scheduled_export.file_read")
    .eq("object_id", exportId).not("access_key_id", "is", null).gte("at", since).order("id", { ascending: false }).limit(1000);
  if (error) throw new Error(UNREAD);
  const rows = await openRows("audit_events", ws, (data ?? []) as { id: number; details: { run?: number; file?: string } }[]);
  const read = new Set(rows.filter((r) => r.details.run === number).map((r) => r.details.file));
  return names.every((n) => read.has(n));
}

/** One file of a run, byte for byte as written; in the Audit Log before it is handed over. The run is marked as fetched once every file of it has been. */
export async function apiExportFile(actor: Actor | KeyActor, exportId: string, number: number, name: string): Promise<{ name: string; content: string; sha256: string }> {
  const g = await gate(actor, exportId);
  if (!Number.isInteger(number) || number < 1 || number > MAX_NUMBER) throw new Forbidden();
  const ws = actor.workspaceId;
  const { data: run, error } = await db().from("export_runs").select("id, created_at, files").eq("workspace_id", ws).eq("export_id", g.exportId).eq("number", number).maybeSingle();
  if (error) throw new Error(UNREAD);
  const found = run ? await openExportRunFile(ws, run.id as string, name) : null;
  if (!run || !found) throw new Forbidden();
  await auditOrRefuse(creatorOf(actor), { kind: "scheduled_export.file_read", object: { type: "scheduled_export", id: g.exportId, name: g.name }, details: { run: number, file: found.name }, accessKeyId: g.keyId });
  if (await allFilesRead(ws, g.exportId, number, run.created_at as string, (run.files as ApiExportRun["files"]).map((f) => f.name))) {
    // The first complete fetch only; the Audit Log has each one.
    const marked = await db().from("export_runs").update({ fetched_at: new Date().toISOString() }).eq("workspace_id", ws).eq("id", run.id as string).is("fetched_at", null);
    if (marked.error) throw new Error(UNREAD);
  }
  return found;
}
