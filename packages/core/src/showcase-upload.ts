// The Showcase service's write side before any building (GLOSSARY: Showcase File, Showcase Partner; spec 0101 ticket 6 part A and
// decisions 16, 20, 21 and 23): a Showcase File is stored for a Showcase, the jobs that build, check, reset or tear it down are
// queued, and a job is looked at or cancelled. Nothing here builds anything: the job route (a later part) runs the Runner, in steps.
// SECURITY: the bytes are outside input. They pass the SAME check as `check` (checkBundleBytes) before anything is stored; the
// digest the caller names must match the files; the Partner's quotas are checked here, before anything is queued or stored, and the
// last place is taken by the database under a lock. Every function goes through the Partner gate first, so another Partner's
// Showcase and a missing one get the same answer (ShowcaseNotFound), and an error says which limit, never a path or database text.
import { digestOf } from "@ziffr/showcase";
import { Refused } from "./actor";
import { db } from "./db";
import { recordInstallationEvent } from "./installation-admins";
import { checkBundleBytes, type BundleCheck } from "./showcase-api";
import { ShowcaseNotFound, showcaseGate, type ShowcaseServiceActor } from "./showcase-service";
import { expectLiveRefusal, heldRefusal, linkedRefusal, type ApplyAsk } from "./showcase-apply-guard";
import { RUNNER_VERSION } from "./showcase-runner";
import { showcaseRunnerActor } from "./showcase-runner-actor";
import { ShowcaseRefused } from "./showcase-switch";
import { recordShowcaseVersion, SHOWCASE_MAX_PINS, type ShowcaseVersionSource } from "./showcase-versions";
import type { ExpandedShowcase } from "@ziffr/showcase";

/** A second job (or a new file) for a Showcase that has a job not finished: HTTP 409. */
export class ShowcaseConflict extends ShowcaseRefused {
  constructor(message: string) {
    super(message);
    this.name = "ShowcaseConflict";
  }
}
/** A digest that is badly written or does not match the files: HTTP 400 (decision 16). */
export class ShowcaseBadDigest extends Refused {
  constructor(message: string) {
    super(message);
    this.name = "ShowcaseBadDigest";
  }
}
/** A limit of calls an hour: HTTP 429, with the plain words of which one. */
export class ShowcaseSlowDown extends ShowcaseRefused {
  constructor(message: string) {
    super(message);
    this.name = "ShowcaseSlowDown";
  }
}

/** The kinds of job: build from the stored file, check what stands, build again from nothing, tear down and delete. */
export type ShowcaseJobKind = "apply" | "verify" | "reset" | "delete";
/** One job as its Partner sees it: no cursor, no internals. */
export type ShowcaseJobView = {
  id: string; showcase: string; kind: ShowcaseJobKind; state: "queued" | "running" | "done" | "failed" | "cancelled";
  progress: { done: number; total: number; step: string }; report: unknown; error: string | null;
  cancelRequested: boolean; createdAt: string; startedAt: string | null; finishedAt: string | null;
};
/** What storing a file answers: stored or unchanged, the digest of its files and the number of Workspaces. */
export type ShowcaseUploadResult =
  | { ok: true; status: "stored" | "unchanged"; digest: string; workspaces: number }
  /** The Showcase is held: the file is kept as a held Showcase Version (its number here), not built (spec 0102 decision 22). */
  | { ok: true; status: "held"; digest: string; workspaces: number; version: number }
  | { ok: false; check: BundleCheck };

/** The most Workspaces all Showcases of this Installation may hold (decision 23; the setting ZIFFR_SHOWCASE_MAX_WORKSPACES_TOTAL). */
export const SHOWCASE_WORKSPACES_TOTAL = 2000;
const NAME = /^[a-z][a-z0-9-]{0,38}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DIGEST = /^(?:sha256:)?([0-9a-f]{64})$/;
const KINDS: readonly string[] = ["apply", "verify", "reset", "delete"];

/** The Partner and the Showcase a call is about. */
export type Held = { partner: { id: string; slug: string; max_workspaces: number; max_workspaces_per_showcase: number; max_uploads_per_hour: number; max_builds_per_hour: number }; showcase: { id: string; showcaseId: string; sourceRepo: string | null; held: boolean } };

/** The Partner's limits and the Showcase (its uuid and id), after the gate for building. The one door of this file. */
export async function heldShowcase(actor: ShowcaseServiceActor, name: string, scope: "showcase:build" | "showcase:read" = "showcase:build"): Promise<Held> {
  const { partner } = await showcaseGate(actor, "builder", scope);
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data: showcase } = await db().from("showcases").select("id, showcase_id, source_repo, held").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!showcase) throw new ShowcaseNotFound();
  const { data: limits, error } = await db().from("showcase_partners").select("max_workspaces, max_workspaces_per_showcase, max_uploads_per_hour, max_builds_per_hour").eq("id", partner.id).single();
  if (error || !limits) throw new Error("The Partner's limits could not be read.");
  return { partner: { id: partner.id, slug: partner.slug, ...limits } as Held["partner"], showcase: { id: showcase.id as string, showcaseId: showcase.showcase_id as string, sourceRepo: (showcase.source_repo as string | null) ?? null, held: showcase.held === true } };
}

async function installationWorkspaceCap(): Promise<number> {
  const { data } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_SHOWCASE_MAX_WORKSPACES_TOTAL").maybeSingle();
  const n = Number(String(data?.value ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : SHOWCASE_WORKSPACES_TOTAL;
}

/** The sentence for a database refusal of the upload or the queue; never the database's own words. */
export function refusal(error: { message?: string } | null, workspaces?: number, h?: Held, cap?: number): Error | null {
  if (!error) return null;
  const m = String(error.message ?? "");
  if (m.includes("showcase_job_active")) return new ShowcaseConflict("A job of this Showcase is still running or waiting. Wait for it to finish, or cancel it, and try again.");
  if (m.includes("showcase_upload_quota")) return new ShowcaseSlowDown("Your Partner has uploaded too many files this hour. Try again later.");
  if (m.includes("showcase_build_quota")) return new ShowcaseSlowDown("Your Partner has started too many builds this hour. Try again later.");
  const mine = /showcase_partner_quota (\d+)/.exec(m);
  if (mine && h) return new ShowcaseRefused(`Your Partner may have ${h.partner.max_workspaces} Workspaces in all; its other Showcases have ${mine[1]}${workspaces ? ` and this file makes ${workspaces}` : " and this one makes more"}. Tear one down or ask for more.`);
  if (m.includes("showcase_total_quota")) return new ShowcaseRefused(`This Installation may hold ${cap ?? SHOWCASE_WORKSPACES_TOTAL} Showcase Workspaces in all, and there is no room for ${workspaces ?? "these"} more now. Try again later or ask Ziffr.`);
  if (m.includes("showcase_pin_limit")) return new ShowcaseRefused(`A Showcase may have ${SHOWCASE_MAX_PINS} pinned Versions. Unpin one first.`);
  if (m.includes("showcase_version_gone")) return new ShowcaseRefused("This Showcase has no such Version.");
  if (m.includes("showcase_version_unpinnable")) return new ShowcaseRefused("A Version that failed, or one that is only held, cannot be pinned.");
  if (m.includes("showcase_bundle_gone")) return new ShowcaseRefused("The file of that Version is no longer kept, so it cannot be pinned. Its plan can still be read and compared.");
  if (m.includes("showcase_gone") || m.includes("showcase_job_gone")) return new ShowcaseNotFound();
  return new Error("The request could not be stored.");
}

/** The 64 hexadecimal digits a caller says its files have, or null when it says nothing; a badly written one is refused (400). */
export function claimedDigestOf(claimed: string | null | undefined): string | null {
  if (claimed == null) return null;
  const m = DIGEST.exec(String(claimed).trim().toLowerCase());
  if (!m) throw new ShowcaseBadDigest("The digest is sha256: and 64 hexadecimal digits.");
  return m[1]!;
}
/** Refuses (400) a claimed digest that is not the digest of the files. */
export function assertDigestMatches(claimed: string | null, digest: string): void {
  if (claimed && claimed !== digest) throw new ShowcaseBadDigest("The digest does not match the files. Send the digest of the files in this bundle.");
}

const perShowcaseWords = (h: Held, workspaces: number) => `A Showcase of your Partner may have ${h.partner.max_workspaces_per_showcase} Workspaces; this file makes ${workspaces}. Take some out or ask for more.`;

/** The sentence for the first quota a file of `workspaces` Workspaces would break, or null: the same arithmetic as an upload, read
 * without a lock (a dry run's answer is a look, the upload's own check under the lock is the one that decides). */
export async function quotaRefusal(h: Held, workspaces: number): Promise<string | null> {
  if (workspaces > h.partner.max_workspaces_per_showcase) return perShowcaseWords(h, workspaces);
  const mine = await db().rpc("showcase_claimed", { p_partner: h.partner.id, p_except: h.showcase.id });
  if (typeof mine.data === "number" && mine.data + workspaces > h.partner.max_workspaces) return refusal({ message: `showcase_partner_quota ${mine.data}` }, workspaces, h)!.message;
  const cap = await installationWorkspaceCap();
  const all = await db().rpc("showcase_claimed", { p_partner: null, p_except: h.showcase.id });
  if (typeof all.data === "number" && all.data + workspaces > cap) return refusal({ message: "showcase_total_quota" }, workspaces, h, cap)!.message;
  return null;
}

/** Stores the Showcase File of one Showcase, after the same checks `check` runs. `claimedDigest` is the digest the caller says the
 * files have (sha256 of the sorted paths and bytes, as the kit writes it); when given, it must match. The same files again answer
 * `unchanged` and change nothing. A file with mistakes is not stored (`ok: false`, with each mistake in the kit's own sentences). */
export async function uploadShowcase(actor: ShowcaseServiceActor, name: string, bytes: Uint8Array, contentType: string | undefined, claimedDigest?: string | null, source?: ShowcaseVersionSource): Promise<ShowcaseUploadResult> {
  const h = await heldShowcase(actor, name);
  // A Showcase linked to a repository takes a file only from it (spec 0102 decision 23).
  const foreign = linkedRefusal(h.showcase.sourceRepo, source);
  if (foreign) throw new ShowcaseRefused(foreign);
  const asked = claimedDigestOf(claimedDigest);
  const result = checkBundleBytes(bytes, contentType);
  const { expanded, files } = result;
  const check: BundleCheck = { ...result };
  delete (check as { expanded?: unknown }).expanded;
  delete (check as { files?: unknown }).files;
  delete (check as { shape?: unknown }).shape;
  if (!result.ok || !expanded || !files) return { ok: false, check };
  const digest = (await digestOf(files)).replace(/^sha256:/, "");
  assertDigestMatches(asked, digest);
  const workspaces = expanded.workspaces.length;
  // The counts in the file against the Partner's limits, before anything is stored (decision 23).
  if (workspaces > h.partner.max_workspaces_per_showcase) throw new ShowcaseRefused(perShowcaseWords(h, workspaces));
  const cap = await installationWorkspaceCap();
  // The shape the check actually read, never a guess from the first bytes.
  const type = result.shape === "zip" ? "application/zip" : "application/json";
  if (h.showcase.held) return await keepAsHeld(actor, h, expanded, bytes, type, digest, source);
  const { data, error } = await db().rpc("showcase_bundle_put", { p_showcase: h.showcase.id, p_bytes: `\\x${Buffer.from(bytes).toString("hex")}`, p_type: type, p_digest: digest, p_workspaces: workspaces, p_by: actor.personId, p_uploads_per_hour: h.partner.max_uploads_per_hour, p_max_workspaces: h.partner.max_workspaces, p_max_total: cap });
  const plain = refusal(error, workspaces, h, cap);
  if (plain) throw plain;
  const status = data === "unchanged" ? "unchanged" : "stored";
  if (status === "stored") await recordInstallationEvent(actor.personId, "showcase.file_stored", h.showcase.showcaseId);
  return { ok: true, status, digest: `sha256:${digest}`, workspaces };
}

/** A file pushed to a held Showcase (decision 22): checked like any other, kept as the one held Version (the older held one goes) and
 * not stored as the file to build, so a nightly reset still builds what is live. The same file as the live or the held one changes nothing. */
async function keepAsHeld(actor: ShowcaseServiceActor, h: Held, file: ExpandedShowcase, bytes: Uint8Array, type: string, digest: string, source?: ShowcaseVersionSource): Promise<ShowcaseUploadResult> {
  const workspaces = file.workspaces.length;
  const { data: same } = await db().from("showcase_versions").select("seq").eq("showcase_uuid", h.showcase.id).eq("digest", digest).in("state", ["live", "held"]).limit(1);
  if (same?.length) return { ok: true, status: "unchanged", digest: `sha256:${digest}`, workspaces };
  // A held push costs a compile and a stored copy like an upload: one of the Partner's uploads an hour, counted under its lock.
  const spent = await db().rpc("showcase_dry_run_spend", { p_partner: h.partner.id, p_uploads_per_hour: h.partner.max_uploads_per_hour });
  const plain = refusal(spent.error, workspaces, h);
  if (plain) throw plain;
  const version = await recordShowcaseVersion(await showcaseRunnerActor(), {
    showcaseUuid: h.showcase.id, digest, runnerVersion: RUNNER_VERSION, file, type, bytes, state: "held", by: actor.personId, ...(source ? { source, provenance: "stated" as const } : {}),
  });
  await recordInstallationEvent(actor.personId, "showcase.file_held", h.showcase.showcaseId);
  return { ok: true, status: "held", digest: `sha256:${digest}`, workspaces, version };
}

/** Whether the stored file is the file of the live Version (it is, unless something stored a file that was never applied). */
export async function storedIsLive(showcaseUuid: string): Promise<boolean> {
  const [{ data: stored }, { data: live }] = await Promise.all([
    db().from("showcase_bundles").select("digest").eq("showcase_uuid", showcaseUuid).maybeSingle(),
    db().from("showcase_versions").select("digest").eq("showcase_uuid", showcaseUuid).eq("state", "live").maybeSingle(),
  ]);
  return Boolean(stored && live && stored.digest === live.digest);
}

/** The sentence an apply of a held Showcase is refused with: which Version stands and which waits. */
export async function heldSentence(showcaseUuid: string): Promise<string> {
  const { data } = await db().from("showcase_versions").select("seq").eq("showcase_uuid", showcaseUuid).eq("state", "held").order("seq", { ascending: false }).limit(1).maybeSingle();
  return heldRefusal(await liveVersionSeq(showcaseUuid), (data?.seq as number | undefined) ?? null);
}

const asJob = (r: Record<string, unknown>, showcase: string): ShowcaseJobView => ({
  id: r.id as string, showcase, kind: r.kind as ShowcaseJobKind, state: r.state as ShowcaseJobView["state"], progress: r.progress as ShowcaseJobView["progress"],
  report: r.report ?? null, error: (r.error as string | null) ?? null, cancelRequested: r.cancel_requested_at != null,
  createdAt: r.created_at as string, startedAt: (r.started_at as string | null) ?? null, finishedAt: (r.finished_at as string | null) ?? null,
});
const JOB_COLUMNS = "id, kind, state, progress, report, error, cancel_requested_at, created_at, started_at, finished_at";

/** The number of the Version that is live now, or null when none is (a Showcase that has only been built by an older Runner). */
export async function liveVersionSeq(showcaseUuid: string): Promise<number | null> {
  const { data } = await db().from("showcase_versions").select("seq").eq("showcase_uuid", showcaseUuid).eq("state", "live").maybeSingle();
  return (data?.seq as number | undefined) ?? null;
}

/** Refuses (409) when the Version the caller expected live is not the live one; nothing is queued or changed. */
async function assertExpectedLive(showcaseUuid: string, expected: number | null | undefined): Promise<void> {
  if (expected === undefined) return;
  const words = expectLiveRefusal(expected, await liveVersionSeq(showcaseUuid));
  if (words) throw new ShowcaseConflict(words);
}

/** Checks a signed-in person may make an hour on the Partner upload page (their own limit: the page has no Showcase Key to count). */
export const SHOWCASE_CHECKS_PER_HOUR = 60;

/** Counts one check of a file made by a signed-in person on the Partner upload page, and refuses past SHOWCASE_CHECKS_PER_HOUR an hour.
 * Call it before the file is read. A call made with a Showcase Key is not counted here (its key limit applies). A failure to ask is a
 * refusal, never a pass. */
export async function admitShowcaseSessionCheck(actor: ShowcaseServiceActor): Promise<void> {
  if (actor.viaKey) return;
  await showcaseGate(actor, "builder");
  const { data, error } = await db().rpc("showcase_check_admit", { p_person: actor.personId, p_limit: SHOWCASE_CHECKS_PER_HOUR });
  if (error || typeof data !== "number") throw new ShowcaseSlowDown("Checks could not be counted just now. Try again in a moment.");
  if (data > 0) throw new ShowcaseSlowDown(`You have checked too many files this hour. Try again in ${Math.max(1, Math.ceil(data / 60))} minutes.`);
}

/** What a rollback or an unhold says about the apply it queues: the source it records on the Version and how far that is to be believed. */
export type InternalApply = {
  source: Record<string, unknown>; provenance: "verified" | "stated";
  /** The file to make the Showcase's file, stored and queued in one database step (nothing is stored when the queue refuses). */
  file?: { bytes: Uint8Array; type: string; digest: string; workspaces: number };
  /** An unhold: the hold ends in the same database step that stores the file and queues the apply. */
  endHold?: boolean;
};

/** Queues a job for one Showcase: `apply` builds from the stored file, `verify` checks what stands, `reset` builds again from nothing,
 * `delete` tears the Workspaces down and then the record. A job of this Showcase that is not finished answers 409; so does a
 * Partner past its builds an hour (429). Refused when there is no file to build from. */
export async function queueShowcaseJob(actor: ShowcaseServiceActor, name: string, kind: ShowcaseJobKind, ask: ApplyAsk = {}, internal?: InternalApply): Promise<ShowcaseJobView> {
  if (!KINDS.includes(kind)) throw new Refused("That job is not one of apply, verify, reset or delete.");
  const h = await heldShowcase(actor, name);
  if (kind === "apply") {
    // A rollback or an unhold (`internal`, only ever made by showcase-hold.ts, never read from a request) re-applies what the Showcase
    // already holds: it is allowed on a linked and on a held Showcase (decisions 22 and 23).
    if (!internal) {
      const foreign = linkedRefusal(h.showcase.sourceRepo, ask.source);
      if (foreign) throw new ShowcaseRefused(foreign);
      if (h.showcase.held) throw new ShowcaseConflict(await heldSentence(h.showcase.id));
    }
    await assertExpectedLive(h.showcase.id, ask.expectLive);
  }
  // While held, what is stored must be what is live: a file stored but never applied is not built by a reset (decision 22).
  if (kind === "reset" && h.showcase.held && !(await storedIsLive(h.showcase.id))) throw new ShowcaseConflict(await heldSentence(h.showcase.id));
  if ((kind === "apply" || kind === "reset") && !internal?.file) {
    const { data } = await db().from("showcase_bundles").select("digest").eq("showcase_uuid", h.showcase.id).maybeSingle();
    if (!data) throw new Refused("This Showcase has no file yet. Upload the Showcase File first.");
  }
  // The precondition, the source and the claim are one step in the database, under the Showcase's lock: a mismatch never queues.
  const applying = kind === "apply";
  const queueArgs = {
    p_showcase: h.showcase.id, p_by: actor.personId, p_builds_per_hour: h.partner.max_builds_per_hour, p_max_workspaces: h.partner.max_workspaces, p_max_total: await installationWorkspaceCap(),
    p_check_expect: applying && ask.expectLive !== undefined, p_expect: applying ? ask.expectLive ?? null : null,
    p_source: applying ? internal?.source ?? ask.source ?? null : null, p_provenance: applying ? (internal ? internal.provenance : ask.source ? ask.provenance ?? "stated" : null) : null,
  };
  const file = applying ? internal?.file : undefined;
  const { data: id, error } = file
    ? await db().rpc(internal?.endHold ? "showcase_reapply_and_unhold" : "showcase_reapply", { ...queueArgs, p_bytes: `\\x${Buffer.from(file.bytes).toString("hex")}`, p_type: file.type, p_digest: file.digest, p_workspaces: file.workspaces, p_uploads_per_hour: h.partner.max_uploads_per_hour })
    : await db().rpc("showcase_job_queue", { ...queueArgs, p_kind: kind });
  const expectMiss = /showcase_expect_live (\d+|none)/.exec(String(error?.message ?? ""));
  if (expectMiss) {
    const words = expectLiveRefusal(ask.expectLive ?? null, expectMiss[1] === "none" ? null : Number(expectMiss[1]));
    throw new ShowcaseConflict(words ?? "The live Version is not the one you expected. Nothing was applied.");
  }
  const plain = refusal(error, file?.workspaces, h);
  if (plain) throw plain;
  await recordInstallationEvent(actor.personId, `showcase.job_${kind}`, h.showcase.showcaseId);
  const { data: row } = await db().from("showcase_jobs").select(JOB_COLUMNS).eq("id", id as string).single();
  return asJob(row as Record<string, unknown>, name);
}

/** One job of the actor's Partner. Another Partner's job, a missing one and a badly written id are the same 404. */
export async function getShowcaseJob(actor: ShowcaseServiceActor, jobId: string): Promise<ShowcaseJobView> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  if (typeof jobId !== "string" || !UUID.test(jobId)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcase_jobs").select(`${JOB_COLUMNS}, showcase_name`).eq("id", jobId).eq("partner_id", partner.id).maybeSingle();
  // The job keeps the Showcase's name, so a delete job can be followed after its Showcase's record is gone (spec 0101 decision 18).
  const name = (data?.showcase_name as string | null | undefined) ?? undefined;
  if (!data || !name || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  return asJob(data as unknown as Record<string, unknown>, name);
}

/** The newest job of one Showcase, for its status; null when none ever ran. */
export async function latestShowcaseJob(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseJobView | null> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data: s } = await db().from("showcases").select("id").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!s) throw new ShowcaseNotFound();
  const { data } = await db().from("showcase_jobs").select(JOB_COLUMNS).eq("showcase_uuid", s.id as string).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data ? asJob(data as Record<string, unknown>, name) : null;
}

/** Cancels a job: one that waits ends at once; one that runs is asked to stop, and the job route then tears down what it built, so
 * no half-built Workspace is left. A finished job is left as it is. */
export async function cancelShowcaseJob(actor: ShowcaseServiceActor, jobId: string): Promise<ShowcaseJobView> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:build");
  const job = await getShowcaseJob(actor, jobId);
  const { error } = await db().rpc("showcase_job_cancel", { p_job: jobId, p_partner: partner.id });
  const plain = refusal(error);
  if (plain) throw plain;
  await recordInstallationEvent(actor.personId, "showcase.job_cancel", job.showcase);
  return getShowcaseJob(actor, jobId);
}
