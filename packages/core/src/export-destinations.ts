// The destination of a Scheduled Export (GLOSSARY: Scheduled Export; spec 0132, tickets #3518 and #3519; ADR 0023): one
// S3-compatible storage or SFTP server the files of its Export Runs are pushed to. Every operation takes the Actor first,
// with the same gate as the definition: Owners and Admins, never an Access Key or the demo, not in a Practice Workspace.
// SECURITY: the login (access key id and secret, or user and password or private key) is sealed with the Workspace Key and
// written once. It is never returned, logged, put in the Audit Log, an error, an export or a Webhook. Whoever changes where
// the files go must give the login again, and an SFTP server's host key is then confirmed again. Ids from input are looked
// up only inside the actor's Workspace.
import { isIP } from "node:net";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { privateMailHost } from "./mail-hosts";
import { outboundUrlProblem } from "./outbound-request";
import { assertMayLeave } from "./practice";
import { putS3Object, S3_PROBLEM_WORDS, type S3Target } from "./s3-put";
import { assertManagesExports, storedScheduledExports, type ScheduledExport } from "./scheduled-exports";
import { exportPrivateHosts, exportPushAllowed } from "./scheduled-export-settings";
import { settingsInEffectFresh } from "./settings-in-effect";
import { privateKeyProblem, putSftpFile, readSftpHostKey, SFTP_PROBLEM_WORDS, type SftpTarget } from "./sftp-put";
import { trialEnded } from "./trials";
import { workspaceCipher } from "./workspace-keys";

/** A destination as an Owner or Admin reads it: where the files go, and never the login. For SFTP, `hostKey` is the
 * confirmed fingerprint (nothing is sent without it) and `seenHostKey` the one the last test saw, waiting to be confirmed. */
export type ExportDestination =
  | { kind: "s3"; endpoint: string; region: string; bucket: string; prefix: string; updatedAt: string }
  | { kind: "sftp"; host: string; port: number; folder: string; signIn: "password" | "key"; hostKey: string | null; seenHostKey: string | null; updatedAt: string };
/** What a person gives; every field is checked here, whatever the type says. */
export type ExportDestinationInput =
  | { kind?: "s3"; endpoint: string; region?: string; bucket: string; prefix?: string; accessKeyId: string; secretKey: string }
  | { kind: "sftp"; host: string; port?: number; folder?: string; user: string; password?: string; privateKey?: string; passphrase?: string };

/** What Test connection answers. `hostKey` is a server's fingerprint to show; with `confirm` the person may confirm it. */
export type ExportTestResult = { ok: true } | { ok: false; reason: string; hostKey?: string; confirm?: boolean };

/** Every reason a push can fail for, in words for people. */
export const PUSH_PROBLEM_WORDS: Record<string, string> = { ...S3_PROBLEM_WORDS, ...SFTP_PROBLEM_WORDS, off: "Sending files to storage is switched off on this Installation." };

/** The opened destination, for sending only. */
export type ExportTarget = ({ kind: "s3" } & S3Target | ({ kind: "sftp" } & SftpTarget)) & { prefix: string; updatedAt: string };

/** The object Test connection writes, under the folder prefix. */
export const TEST_OBJECT = "ziffr-connection-test.txt";
const TEST_EVERY_MS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_FOUND = "That Scheduled Export was not found.";
const NO_DESTINATION = "This Scheduled Export has no destination.";
const OFF = "Sending files to storage is switched off on this Installation.";
const SAVE_FAILED = "The destination could not be saved. Try again in a moment.";
const READ_FAILED = "The destination could not be read. Try again in a moment.";

async function ownExport(actor: Actor, id: unknown): Promise<ScheduledExport> {
  assertManagesExports(actor);
  const [exp] = typeof id === "string" && UUID.test(id) ? await storedScheduledExports(actor.workspaceId, id) : [];
  if (!exp) throw new Forbidden(NOT_FOUND);
  return exp;
}

/** What every act that sends or prepares sending needs; answers the private hosts a destination may name. */
async function assertMaySend(workspaceId: string): Promise<string[]> {
  await assertMayLeave(workspaceId, "webhook");
  if (await trialEnded(workspaceId)) throw new Refused("The trial of this Workspace is over or the Workspace is closed, so nothing is exported.");
  const settings = await settingsInEffectFresh();
  if (!exportPushAllowed(settings)) throw new Refused(OFF);
  return exportPrivateHosts(settings);
}

function text(value: unknown, shape: RegExp, refusal: string): string {
  const t = typeof value === "string" ? value.trim() : "";
  if (!shape.test(t)) throw new Forbidden(refusal);
  return t;
}

const BAD_PREFIX = "A folder has at most 200 letters, digits, dots, hyphens, underscores and slashes.";

/** A folder as `a/b/`, or nothing. */
function folder(value: unknown): string {
  if (value !== undefined && typeof value !== "string") throw new Forbidden(BAD_PREFIX);
  const folders = String(value ?? "").trim().split("/").filter(Boolean);
  if (folders.join("/").length > 200 || !folders.every((f) => /^[A-Za-z0-9._-]+$/.test(f) && f !== "." && f !== "..")) throw new Forbidden(BAD_PREFIX);
  return folders.map((f) => `${f}/`).join("");
}

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Forbidden("Say where the files go.");
  return input as Record<string, unknown>;
}

function cleanS3(i: Record<string, unknown>, privateHosts: string[]) {
  const address = text(i.endpoint, /^.{1,300}$/, "Give the endpoint address of the storage.");
  const problem = outboundUrlProblem(address, { privateHosts });
  if (problem) throw new Forbidden(problem);
  const url = new URL(address);
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) throw new Forbidden("Give the endpoint without a path, such as https://s3.eu-central-1.amazonaws.com. The bucket and folder have fields of their own.");
  const bucket = text(i.bucket, /^(?!.*\.\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "Give the bucket name: 3 to 63 small letters, digits, dots and hyphens.");
  const region = i.region === undefined || i.region === "" ? "us-east-1" : text(i.region, /^[a-z0-9-]{1,64}$/, "Give the region, such as eu-central-1 or auto.");
  return {
    endpoint: url.origin, region, bucket, prefix: folder(i.prefix),
    accessKeyId: text(i.accessKeyId, /^[A-Za-z0-9+=_.@-]{1,128}$/, "Give the access key id."),
    secretKey: text(i.secretKey, /^[\x21-\x7e]{1,200}$/, "Give the secret access key."),
  };
}

const given = (v: unknown) => v !== undefined && v !== null && v !== "";

async function cleanSftp(i: Record<string, unknown>, privateHosts: string[]) {
  const BAD_HOST = "Give the server's host name or IP address, without sftp:// and without a port.";
  const host = text(i.host, /^[^/@\s]{1,253}$/, BAD_HOST).toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!isIP(host) && !/^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)*$/.test(host)) throw new Forbidden(BAD_HOST);
  if (!privateHosts.includes(host) && privateMailHost(host)) throw new Forbidden("That address is inside this server's own network.");
  const port = i.port === undefined || i.port === "" ? 22 : Number(i.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Forbidden("Give a port from 1 to 65535.");
  // A leading slash means a path from the server's root; without one it is from the login's own folder.
  const path = folder(i.folder);
  const prefix = path && String(i.folder).trim().startsWith("/") ? `/${path}` : path;
  const user = text(i.user, /^[\x21-\x7e]{1,128}$/, "Give the user name.");
  if (given(i.password) === given(i.privateKey)) throw new Forbidden("Give either a password or a private key.");
  const secret = (v: unknown, most: number, refusal: string): string | null => {
    if (!given(v)) return null;
    if (typeof v !== "string" || v.length > most || v.includes("\0")) throw new Forbidden(refusal);
    return v;
  };
  const password = secret(i.password, 200, "A password has at most 200 characters.");
  const privateKey = secret(i.privateKey, 16_000, "That private key is too long.")?.trim().replace(/\r\n/g, "\n") ?? null;
  const passphrase = privateKey === null ? null : secret(i.passphrase, 200, "A passphrase has at most 200 characters.");
  if (privateKey !== null) {
    const problem = await privateKeyProblem(`${privateKey}\n`, passphrase ?? undefined);
    if (problem) throw new Forbidden(problem);
  }
  return { host, port, prefix, user, password, privateKey: privateKey === null ? null : `${privateKey}\n`, passphrase };
}

const COLUMNS = "kind, endpoint, region, bucket, prefix, host, port, sftp_password, host_key, seen_host_key, updated_at";

/** Where a Scheduled Export's files go, without the login; null when nowhere. */
export async function getExportDestination(actor: Actor, exportId: string): Promise<ExportDestination | null> {
  const exp = await ownExport(actor, exportId);
  const { data, error } = await db().from("export_destinations").select(COLUMNS).eq("workspace_id", actor.workspaceId).eq("export_id", exp.id).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!data) return null;
  const updatedAt = data.updated_at as string;
  // The sealed password is read only to say which way of signing in is used; it is never handed on.
  return data.kind === "sftp"
    ? { kind: "sftp", host: data.host as string, port: data.port as number, folder: data.prefix as string, signIn: data.sftp_password ? "password" : "key", hostKey: (data.host_key as string | null) ?? null, seenHostKey: (data.seen_host_key as string | null) ?? null, updatedAt }
    : { kind: "s3", endpoint: data.endpoint as string, region: data.region as string, bucket: data.bucket as string, prefix: data.prefix as string, updatedAt };
}

/** Runs still waiting are tried soon. */
async function pushSoon(workspaceId: string, exportId: string): Promise<void> {
  await db().from("export_runs").update({ push_next_at: new Date().toISOString() }).eq("workspace_id", workspaceId).eq("export_id", exportId).eq("push_state", "waiting");
}

/** Sets or replaces the destination of a Scheduled Export; the login is given every time. Runs still waiting are tried there
 * soon. An SFTP server's host key has to be confirmed again before anything is sent. */
export async function setExportDestination(actor: Actor, exportId: string, input: ExportDestinationInput): Promise<void> {
  const exp = await ownExport(actor, exportId);
  const ws = actor.workspaceId;
  const i = record(input);
  if (given(i.kind) && i.kind !== "s3" && i.kind !== "sftp") throw new Forbidden("Choose S3-compatible storage or SFTP.");
  const privateHosts = await assertMaySend(ws);
  const s3 = i.kind === "sftp" ? null : cleanS3(i, privateHosts);
  const sftp = i.kind === "sftp" ? await cleanSftp(i, privateHosts) : null;
  const cipher = await workspaceCipher(ws);
  const seal = (column: string, plain: string | null | undefined) => (plain === null || plain === undefined ? null : cipher.seal({ table: "export_destinations", column, row: exp.id }, plain));
  const { error } = await db().from("export_destinations").upsert({
    export_id: exp.id, workspace_id: ws, kind: sftp ? "sftp" : "s3", endpoint: s3?.endpoint ?? null, region: s3?.region ?? null, bucket: s3?.bucket ?? null,
    prefix: (s3 ?? sftp)!.prefix, access_key_id: seal("access_key_id", s3?.accessKeyId), secret_key: seal("secret_key", s3?.secretKey),
    host: sftp?.host ?? null, port: sftp?.port ?? null, sftp_account: seal("sftp_account", sftp?.user), sftp_password: seal("sftp_password", sftp?.password),
    sftp_key: seal("sftp_key", sftp?.privateKey), sftp_passphrase: seal("sftp_passphrase", sftp?.passphrase),
    host_key: null, host_key_type: null, seen_host_key: null, seen_host_key_type: null, updated_at: new Date().toISOString(),
  }, { onConflict: "export_id" });
  if (error) throw new Error(SAVE_FAILED);
  await pushSoon(ws, exp.id);
  const details: Record<string, string | number> = sftp ? { host: sftp.host, port: sftp.port } : { endpoint: new URL(s3!.endpoint).host, bucket: s3!.bucket };
  await audit(actor, { kind: "scheduled_export.destination_set", object: { type: "scheduled_export", id: exp.id, name: exp.name }, details });
}

/** Confirms the host key of the SFTP server: the fingerprint the last Test connection showed. From then on every push
 * takes this key only. A confirmed key is not replaced here: save the destination again, with its login, first. */
export async function confirmExportHostKey(actor: Actor, exportId: string, fingerprint: string): Promise<void> {
  const exp = await ownExport(actor, exportId);
  const ws = actor.workspaceId;
  await assertMaySend(ws);
  const REFUSED = "That is not the fingerprint waiting to be confirmed. Test the connection again.";
  if (typeof fingerprint !== "string" || !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint)) throw new Refused(REFUSED);
  const { data: row, error: readError } = await db().from("export_destinations").select("seen_host_key_type, updated_at").eq("workspace_id", ws).eq("export_id", exp.id).eq("kind", "sftp").is("host_key", null).eq("seen_host_key", fingerprint).maybeSingle();
  if (readError) throw new Error(READ_FAILED);
  if (!row) throw new Refused(REFUSED);
  const { data, error } = await db().from("export_destinations").update({ host_key: fingerprint, host_key_type: row.seen_host_key_type, seen_host_key: null, seen_host_key_type: null })
    .eq("workspace_id", ws).eq("export_id", exp.id).eq("updated_at", row.updated_at as string).eq("seen_host_key", fingerprint).is("host_key", null).select("export_id");
  if (error) throw new Error(SAVE_FAILED);
  if (!data?.length) throw new Refused(REFUSED);
  await pushSoon(ws, exp.id);
  await audit(actor, { kind: "scheduled_export.host_key_confirmed", object: { type: "scheduled_export", id: exp.id, name: exp.name }, details: { fingerprint } });
}

/** Removes the destination and its login; runs still waiting are not sent. Allowed also when sending is off. */
export async function removeExportDestination(actor: Actor, exportId: string): Promise<void> {
  const exp = await ownExport(actor, exportId);
  const { data, error } = await db().from("export_destinations").delete().eq("workspace_id", actor.workspaceId).eq("export_id", exp.id).select("export_id");
  if (error) throw new Error(SAVE_FAILED);
  if (!data?.length) throw new Forbidden(NO_DESTINATION);
  await audit(actor, { kind: "scheduled_export.destination_removed", object: { type: "scheduled_export", id: exp.id, name: exp.name } });
}

/** The stored destination with its login opened, for sending only; null when there is none or the login cannot be opened.
 * Never hand what this returns to a caller outside the core. */
export async function openExportTarget(workspaceId: string, exportId: string): Promise<ExportTarget | null> {
  const { data, error } = await db().from("export_destinations").select("*").eq("workspace_id", workspaceId).eq("export_id", exportId).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!data) return null;
  const cipher = await workspaceCipher(workspaceId);
  let unreadable = false;
  const open = (column: string): string | undefined => {
    const stored = data[column] as string | null;
    if (stored === null) return undefined;
    const plain = cipher.open({ table: "export_destinations", column, row: exportId }, stored);
    if (plain === null) unreadable = true;
    return plain ?? undefined;
  };
  const common = { prefix: data.prefix as string, updatedAt: data.updated_at as string };
  const target: ExportTarget = data.kind === "sftp"
    ? { ...common, kind: "sftp", host: data.host as string, port: data.port as number, user: open("sftp_account")!, password: open("sftp_password"), privateKey: open("sftp_key"), passphrase: open("sftp_passphrase"), hostKey: (data.host_key as string | null) ?? null, hostKeyType: (data.host_key_type as string | null) ?? null }
    : { ...common, kind: "s3", endpoint: data.endpoint as string, region: data.region as string, bucket: data.bucket as string, accessKeyId: open("access_key_id")!, secretKey: open("secret_key")! };
  return unreadable ? null : target;
}

/** Test connection: writes one small object to the saved destination and says whether it arrived. For an SFTP server
 * without a confirmed host key, nothing is written and no login sent: the answer carries the fingerprint to confirm. */
export async function testExportDestination(actor: Actor, exportId: string): Promise<ExportTestResult> {
  const exp = await ownExport(actor, exportId);
  const ws = actor.workspaceId;
  const privateHosts = await assertMaySend(ws);
  const target = await openExportTarget(ws, exp.id);
  if (!target) throw new Forbidden(NO_DESTINATION);
  const now = Date.now();
  const taken = await db().from("export_destinations").update({ tested_at: new Date(now).toISOString() }).eq("workspace_id", ws).eq("export_id", exp.id).lt("tested_at", new Date(now - TEST_EVERY_MS).toISOString()).select("export_id");
  if (taken.error) throw new Error(READ_FAILED);
  if (!taken.data?.length) throw new Refused("The connection was tested a moment ago. Wait a few seconds.");
  await audit(actor, { kind: "scheduled_export.destination_tested", object: { type: "scheduled_export", id: exp.id, name: exp.name } });
  const content = "Ziffr can write here.\n";
  const path = `${target.prefix}${TEST_OBJECT}`;
  if (target.kind === "sftp" && !target.hostKey) {
    const seen = await readSftpHostKey(target, privateHosts);
    if (typeof seen === "string") return { ok: false, reason: PUSH_PROBLEM_WORDS.unreachable };
    const kept = await db().from("export_destinations").update({ seen_host_key: seen.fingerprint, seen_host_key_type: seen.type }).eq("workspace_id", ws).eq("export_id", exp.id).eq("updated_at", target.updatedAt);
    if (kept.error) throw new Error(SAVE_FAILED);
    return { ok: false, reason: "Compare this fingerprint with the one of your server, then confirm it. Ziffr has not sent the login yet.", hostKey: seen.fingerprint, confirm: true };
  }
  const problem = target.kind === "sftp"
    ? await putSftpFile(target, path, content, privateHosts, Infinity, true)
    : await putS3Object(target, path, content, privateHosts);
  return problem ? { ok: false, reason: PUSH_PROBLEM_WORDS[problem === "time" ? "unreachable" : problem] } : { ok: true };
}
