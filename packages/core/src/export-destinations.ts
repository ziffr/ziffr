// The destination of a Scheduled Export (GLOSSARY: Scheduled Export; spec 0132, ticket #3518; ADR 0023): one S3-compatible
// storage the files of its Export Runs are pushed to. Every operation takes the Actor first, with the same gate as the
// definition: Owners and Admins, never an Access Key or the demo, not in a Practice Workspace.
// SECURITY: the login (access key id and secret) is sealed with the Workspace Key and written once. It is never returned,
// logged, put in the Audit Log, an error, an export or a Webhook. Whoever changes where the files go must give the login
// again. Ids from input are looked up only inside the actor's Workspace.
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { outboundUrlProblem } from "./outbound-request";
import { assertMayLeave } from "./practice";
import { putS3Object, S3_PROBLEM_WORDS, type S3Target } from "./s3-put";
import { assertManagesExports, storedScheduledExports, type ScheduledExport } from "./scheduled-exports";
import { exportPrivateHosts, exportPushAllowed } from "./scheduled-export-settings";
import { settingsInEffectFresh } from "./settings-in-effect";
import { trialEnded } from "./trials";
import { workspaceCipher } from "./workspace-keys";

/** A destination as an Owner or Admin reads it: where the files go, and never the login. */
export type ExportDestination = { endpoint: string; region: string; bucket: string; prefix: string; updatedAt: string };
/** What a person gives; every field is checked here, whatever the type says. */
export type ExportDestinationInput = { endpoint: string; region?: string; bucket: string; prefix?: string; accessKeyId: string; secretKey: string };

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

function clean(input: unknown, privateHosts: string[]) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Forbidden("Say where the files go.");
  const i = input as Record<string, unknown>;
  const address = text(i.endpoint, /^.{1,300}$/, "Give the endpoint address of the storage.");
  const problem = outboundUrlProblem(address, { privateHosts });
  if (problem) throw new Forbidden(problem);
  const url = new URL(address);
  if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash) throw new Forbidden("Give the endpoint without a path, such as https://s3.eu-central-1.amazonaws.com. The bucket and folder have fields of their own.");
  const bucket = text(i.bucket, /^(?!.*\.\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "Give the bucket name: 3 to 63 small letters, digits, dots and hyphens.");
  const region = i.region === undefined || i.region === "" ? "us-east-1" : text(i.region, /^[a-z0-9-]{1,64}$/, "Give the region, such as eu-central-1 or auto.");
  const BAD_PREFIX = "A folder has at most 200 letters, digits, dots, hyphens, underscores and slashes.";
  if (i.prefix !== undefined && typeof i.prefix !== "string") throw new Forbidden(BAD_PREFIX);
  const folders = String(i.prefix ?? "").trim().split("/").filter(Boolean);
  if (folders.join("/").length > 200 || !folders.every((f) => /^[A-Za-z0-9._-]+$/.test(f) && f !== "." && f !== "..")) throw new Forbidden(BAD_PREFIX);
  return {
    endpoint: url.origin, region, bucket, prefix: folders.map((f) => `${f}/`).join(""),
    accessKeyId: text(i.accessKeyId, /^[A-Za-z0-9+=_.@-]{1,128}$/, "Give the access key id."),
    secretKey: text(i.secretKey, /^[\x21-\x7e]{1,200}$/, "Give the secret access key."),
  };
}

/** Where a Scheduled Export's files go, without the login; null when nowhere. */
export async function getExportDestination(actor: Actor, exportId: string): Promise<ExportDestination | null> {
  const exp = await ownExport(actor, exportId);
  const { data, error } = await db().from("export_destinations").select("endpoint, region, bucket, prefix, updated_at").eq("workspace_id", actor.workspaceId).eq("export_id", exp.id).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  return data ? { endpoint: data.endpoint as string, region: data.region as string, bucket: data.bucket as string, prefix: data.prefix as string, updatedAt: data.updated_at as string } : null;
}

/** Sets or replaces the destination of a Scheduled Export; the login is given every time. Runs still waiting are tried there soon. */
export async function setExportDestination(actor: Actor, exportId: string, input: ExportDestinationInput): Promise<void> {
  const exp = await ownExport(actor, exportId);
  const ws = actor.workspaceId;
  const c = clean(input, await assertMaySend(ws));
  const cipher = await workspaceCipher(ws);
  const seal = (column: string, plain: string) => cipher.seal({ table: "export_destinations", column, row: exp.id }, plain);
  const { error } = await db().from("export_destinations").upsert({
    export_id: exp.id, workspace_id: ws, endpoint: c.endpoint, region: c.region, bucket: c.bucket, prefix: c.prefix,
    access_key_id: seal("access_key_id", c.accessKeyId), secret_key: seal("secret_key", c.secretKey), updated_at: new Date().toISOString(),
  }, { onConflict: "export_id" });
  if (error) throw new Error(SAVE_FAILED);
  await db().from("export_runs").update({ push_next_at: new Date().toISOString() }).eq("workspace_id", ws).eq("export_id", exp.id).eq("push_state", "waiting");
  await audit(actor, { kind: "scheduled_export.destination_set", object: { type: "scheduled_export", id: exp.id, name: exp.name }, details: { endpoint: new URL(c.endpoint).host, bucket: c.bucket } });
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
export async function openExportTarget(workspaceId: string, exportId: string): Promise<(S3Target & { prefix: string; updatedAt: string }) | null> {
  const { data, error } = await db().from("export_destinations").select("endpoint, region, bucket, prefix, access_key_id, secret_key, updated_at").eq("workspace_id", workspaceId).eq("export_id", exportId).maybeSingle();
  if (error) throw new Error(READ_FAILED);
  if (!data) return null;
  const cipher = await workspaceCipher(workspaceId);
  const open = (column: "access_key_id" | "secret_key") => cipher.open({ table: "export_destinations", column, row: exportId }, data[column] as string);
  const accessKeyId = open("access_key_id");
  const secretKey = open("secret_key");
  if (accessKeyId === null || secretKey === null) return null;
  return { endpoint: data.endpoint as string, region: data.region as string, bucket: data.bucket as string, prefix: data.prefix as string, updatedAt: data.updated_at as string, accessKeyId, secretKey };
}

/** Test connection: writes one small object to the saved destination and says whether it arrived. */
export async function testExportDestination(actor: Actor, exportId: string): Promise<{ ok: true } | { ok: false; reason: string }> {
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
  const problem = await putS3Object(target, `${target.prefix}${TEST_OBJECT}`, "Ziffr can write here.\n", privateHosts);
  return problem ? { ok: false, reason: S3_PROBLEM_WORDS[problem === "time" ? "unreachable" : problem] } : { ok: true };
}
