// Rollback, pin and hold of a Showcase (GLOSSARY: Showcase Version, Showcase File; spec 0102 ticket 6, decisions 16, 18, 22 and 23):
// a rollback re-applies a stored file as a new Version; a pin keeps a Version's file past the newest ten and holds the Showcase; a
// hold keeps what is live while files pushed meanwhile wait as one held Version; an unhold (or the last unpin) applies that held
// Version through an ordinary apply. Nothing here builds: each re-apply is a job queued as any apply is, so the quotas, the checks and
// the one-job-per-Showcase rule are the same.
// SECURITY: every call goes through the Partner's own gate for building (`heldShowcase`), so another Partner's Showcase, a missing
// one and a badly written Version number are the same "No such Showcase." The stored file is the Partner's own and is unpacked and
// checked again here as `check` checks it (a newer format may refuse it): nothing is stored or queued then. The `internal` source of a
// re-apply is made here from rows of this Showcase, never from the request, which is why a rollback or an unhold may pass a linked
// Showcase and a hold (decisions 22 and 23). No file, plan or name of a Version leaves in an answer except the job's own report.
import { gunzipSync } from "node:zlib";
import { digestOf } from "@ziffr/showcase";
import { Refused } from "./actor";
import { db } from "./db";
import { recordInstallationEvent } from "./installation-admins";
import { checkBundleBytes } from "./showcase-api";
import { expectLiveRefusal } from "./showcase-apply-guard";
import { ShowcaseNotFound, type ShowcaseServiceActor } from "./showcase-service";
import { ShowcaseRefused } from "./showcase-switch";
import { heldShowcase, liveVersionSeq, queueShowcaseJob, quotaRefusal, refusal, ShowcaseConflict, type Held, type InternalApply, type ShowcaseJobView } from "./showcase-upload";
import { cleanSource, SHOWCASE_MAX_PINS } from "./showcase-versions";

/** Where a Showcase stands after a pin, an unpin, a hold or an unhold: held or not, which Versions are pinned, and the apply that was queued, if one was. */
export type ShowcaseHoldState = { held: boolean; pinned: number[]; job: ShowcaseJobView | null };

/** The most a stored file may be once unpacked (the bundle limit). */
const UNPACKED_MAX = 5_200_000;

/** The Version number a caller names, as a whole number of a sane size, or the same "No such Showcase." a missing one gets. */
function versionNumber(v: unknown): number {
  const n = typeof v === "number" ? v : /^[1-9]\d{0,8}$/.test(String(v)) ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 1_000_000_000) throw new ShowcaseNotFound();
  return n;
}

type VersionRow = { seq: number; digest: string; state: string; source: unknown; provenance: string };

/** The stored file of a Version unpacked and checked, or the sentence for why it cannot be used. Nothing is changed here. */
async function storedVersionFile(showcaseUuid: string, row: VersionRow): Promise<{ bytes: Uint8Array; type: string; digest: string; workspaces: number }> {
  const { data } = await db().from("showcase_version_bundles").select("bytes, content_type").eq("showcase_uuid", showcaseUuid).eq("digest", row.digest).maybeSingle();
  if (!data) throw new Refused(`The file of Version ${row.seq} is no longer kept, so it cannot be applied again. Its plan can still be read and compared. Nothing was changed.`);
  const hex = String(data.bytes);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(gunzipSync(Buffer.from(hex.startsWith("\\x") ? hex.slice(2) : hex, "hex"), { maxOutputLength: UNPACKED_MAX }));
  } catch {
    throw new Refused(`The file of Version ${row.seq} cannot be read any more, so it cannot be applied again. Nothing was changed.`);
  }
  const type = data.content_type as string;
  const checked = checkBundleBytes(bytes, type);
  if (!checked.ok || !checked.expanded || !checked.files) throw new Refused(`This server no longer accepts the file of Version ${row.seq} (its format has changed). Nothing was changed.`);
  const digest = (await digestOf(checked.files)).replace(/^sha256:/, "");
  return { bytes, type, digest, workspaces: checked.expanded.workspaces.length };
}

/** Makes a stored file the Showcase's file to build (the same database step an upload takes, with the same quotas), then queues an
 * ordinary apply of it with the given source. A job that is still running refuses (409) before anything changes. */
async function reapply(actor: ShowcaseServiceActor, h: Held, name: string, file: { bytes: Uint8Array; type: string; digest: string; workspaces: number }, internal: InternalApply, expectLive?: number | null): Promise<ShowcaseJobView> {
  if (file.workspaces > h.partner.max_workspaces_per_showcase) throw new ShowcaseRefused(`A Showcase of your Partner may have ${h.partner.max_workspaces_per_showcase} Workspaces; this file makes ${file.workspaces}. Nothing was changed.`);
  const quota = await quotaRefusal(h, file.workspaces);
  if (quota) throw new ShowcaseRefused(quota);
  const { data: cap } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_MAX_WORKSPACES_TOTAL").maybeSingle();
  const total = Number(String(cap?.value ?? "").trim());
  // The file this Showcase builds from now, kept so that a refused queue (builds an hour, a stale expectLive, a job that began meanwhile)
  // puts it back: a file stored but never applied must not be what a reset builds while the Showcase is held.
  const { data: before } = await db().from("showcase_bundles").select("bytes, content_type, digest, workspaces, stored_by").eq("showcase_uuid", h.showcase.id).maybeSingle();
  const { error } = await db().rpc("showcase_bundle_put", {
    p_showcase: h.showcase.id, p_bytes: `\\x${Buffer.from(file.bytes).toString("hex")}`, p_type: file.type, p_digest: file.digest, p_workspaces: file.workspaces, p_by: actor.personId,
    p_uploads_per_hour: h.partner.max_uploads_per_hour, p_max_workspaces: h.partner.max_workspaces, p_max_total: Number.isInteger(total) && total >= 1 && total <= 1_000_000 ? total : 2000,
  });
  const plain = refusal(error, file.workspaces, h);
  if (plain) throw plain;
  try {
    return await queueShowcaseJob(actor, name, "apply", expectLive === undefined ? {} : { expectLive }, internal);
  } catch (e) {
    if (before && before.digest !== file.digest) await db().from("showcase_bundles").update(before).eq("showcase_uuid", h.showcase.id);
    throw e;
  }
}

/** Applies the stored file of an older Version again, as a new Version (`restored from` the old one). The old Version stays as it was.
 * Refused, with nothing changed, when its file is no longer kept or this server's format no longer accepts it, when it is the live
 * Version, or when `expectLive` is not the live one. Allowed on a held and on a linked Showcase. */
export async function rollbackShowcase(actor: ShowcaseServiceActor, name: string, version: unknown, expectLive?: number | null): Promise<ShowcaseJobView> {
  const h = await heldShowcase(actor, name);
  const seq = versionNumber(version);
  const { data: row } = await db().from("showcase_versions").select("seq, digest, state, source, provenance").eq("showcase_uuid", h.showcase.id).eq("seq", seq).maybeSingle();
  if (!row) throw new ShowcaseNotFound();
  if (row.state === "live") throw new Refused(`Version ${seq} is the live one already. Nothing was changed.`);
  if (row.state === "failed") throw new Refused(`Version ${seq} did not build, so it cannot be applied again. Nothing was changed.`);
  if (row.state === "held") throw new Refused(`Version ${seq} is held, not applied yet. Unhold the Showcase to apply it.`);
  const file = await storedVersionFile(h.showcase.id, row as VersionRow);
  const stale = expectLive === undefined ? null : expectLiveRefusal(expectLive, await liveVersionSeq(h.showcase.id));
  if (stale) throw new ShowcaseConflict(stale);
  const job = await reapply(actor, h, name, file, { source: { kind: "rollback", restoredFrom: seq }, provenance: "verified" }, expectLive);
  await recordInstallationEvent(actor.personId, "showcase.rollback", h.showcase.showcaseId);
  return job;
}

/** A key the CI exchange made (ephemeral) may pin, hold and roll back, but never end a hold a person set: unpin and unhold refuse it. */
async function assertNotPipelineKey(actor: ShowcaseServiceActor): Promise<void> {
  if (!actor.viaKey) return;
  const id = actor.viaKey.keyId;
  const { data } = id ? await db().from("showcase_keys").select("kind").eq("id", id).maybeSingle() : { data: null };
  if (!data || data.kind === "ephemeral") throw new ShowcaseRefused("A key made for a pipeline cannot end a hold. Ask a person to unhold or unpin.");
}

const pinsOf = async (showcaseUuid: string): Promise<number[]> =>
  ((await db().from("showcase_versions").select("seq").eq("showcase_uuid", showcaseUuid).eq("pinned", true).order("seq")).data ?? []).map((r) => r.seq as number);

async function stateOf(showcaseUuid: string, job: ShowcaseJobView | null): Promise<ShowcaseHoldState> {
  const { data } = await db().from("showcases").select("held").eq("id", showcaseUuid).maybeSingle();
  return { held: data?.held === true, pinned: await pinsOf(showcaseUuid), job };
}

/** Ends the hold. When a held Version waits (the newest pushed file), it is applied through an ordinary apply; the hold ends once that
 * apply is queued, so a refused one (a job still running) leaves the Showcase held. */
async function release(actor: ShowcaseServiceActor, h: Held, name: string): Promise<ShowcaseJobView | null> {
  const { data: waiting } = await db().from("showcase_versions").select("seq, digest, state, source, provenance").eq("showcase_uuid", h.showcase.id).eq("state", "held").order("seq", { ascending: false }).limit(1).maybeSingle();
  let job: ShowcaseJobView | null = null;
  if (waiting) {
    const file = await storedVersionFile(h.showcase.id, waiting as VersionRow);
    job = await reapply(actor, h, name, file, { source: cleanSource(waiting.source as never) as unknown as Record<string, unknown>, provenance: waiting.provenance === "verified" ? "verified" : "stated" });
  }
  const { error } = await db().rpc("showcase_hold_set", { p_showcase: h.showcase.id, p_held: false, p_by: actor.personId });
  const plain = refusal(error);
  if (plain) throw plain;
  return job;
}

/** Pins a Version: its file is kept past the newest ten (at most three pins) and the Showcase is held. */
export async function pinShowcaseVersion(actor: ShowcaseServiceActor, name: string, version: unknown): Promise<ShowcaseHoldState> {
  const h = await heldShowcase(actor, name);
  const { error } = await db().rpc("showcase_version_pin", { p_showcase: h.showcase.id, p_seq: versionNumber(version), p_by: actor.personId, p_max: SHOWCASE_MAX_PINS });
  const plain = refusal(error);
  if (plain) throw plain;
  await recordInstallationEvent(actor.personId, "showcase.pin", h.showcase.showcaseId);
  return await stateOf(h.showcase.id, null);
}

/** Takes the pin of one Version away (or of all, when none is named). When no pin is left the hold ends, and a held Version waiting is applied. */
export async function unpinShowcaseVersion(actor: ShowcaseServiceActor, name: string, version?: unknown): Promise<ShowcaseHoldState> {
  await assertNotPipelineKey(actor);
  const h = await heldShowcase(actor, name);
  const { data: left, error } = await db().rpc("showcase_version_unpin", { p_showcase: h.showcase.id, p_seq: version === undefined || version === null ? null : versionNumber(version) });
  const plain = refusal(error);
  if (plain) throw plain;
  await recordInstallationEvent(actor.personId, "showcase.unpin", h.showcase.showcaseId);
  const job = Number(left) === 0 && h.showcase.held ? await release(actor, h, name) : null;
  return await stateOf(h.showcase.id, job);
}

/** Holds the Showcase without pinning: what is live stays, pushed files wait. */
export async function holdShowcase(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseHoldState> {
  const h = await heldShowcase(actor, name);
  const { error } = await db().rpc("showcase_hold_set", { p_showcase: h.showcase.id, p_held: true, p_by: actor.personId });
  const plain = refusal(error);
  if (plain) throw plain;
  await recordInstallationEvent(actor.personId, "showcase.hold", h.showcase.showcaseId);
  return await stateOf(h.showcase.id, null);
}

/** Ends the hold and every pin, and applies the newest held Version once, if one waits. */
export async function unholdShowcase(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseHoldState> {
  await assertNotPipelineKey(actor);
  const h = await heldShowcase(actor, name);
  const job = await release(actor, h, name);
  await db().rpc("showcase_version_unpin", { p_showcase: h.showcase.id, p_seq: null });
  await recordInstallationEvent(actor.personId, "showcase.unhold", h.showcase.showcaseId);
  return await stateOf(h.showcase.id, job);
}
