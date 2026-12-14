// Showcase Versions (GLOSSARY: Showcase Version, Showcase File, Showcase Partner; spec 0102 ticket 4, decisions 15, 16 and 35): every
// apply that changes what a Showcase builds is kept as a numbered Version, with the plan of what it builds (so two Versions can be
// compared after the file itself is gone) and, for the newest few, a compressed copy of the file. This file records a Version at the
// end of a build job (only the job, as the service's Runner person, may) and reads them for the Partner's own people.
// SECURITY: the plan and the stored file hold the same names the Showcase File holds, so they are as confidential as it is. They are
// read only by a person who is a member of the Showcase's Partner (a Showcase Key stands for its maker's membership), by the
// Partner's own check each time, never by an Installation Admin as such: in a hosted Installation an Admin who is no member gets
// the same "No such Showcase." as for another Partner's Showcase (spec 0101 decision 1). Every read names the Partner first and the
// Showcase second, so another Partner's Showcase and a missing one cannot be told apart. The commit message and the email address
// of a person are never stored (decision 15); the source holds only short strings that are clipped here and shown as text.
import { gunzipSync, gzipSync } from "node:zlib";
import { plan, planText, SHOWCASE_FORMAT, type ExpandedShowcase } from "@ziffr/showcase";
import { Refused } from "./actor";
import { db } from "./db";
import type { InstallationActor } from "./installation-admins";
import { isShowcaseRunnerActor } from "./showcase-runner-actor";
import { partnersAreHosted, ShowcaseNotFound, showcaseGate, type ShowcaseServiceActor } from "./showcase-service";

/** The most the stored copies of one Partner's files may take together, compressed (decision 16). */
export const SHOWCASE_VERSION_BUNDLE_QUOTA = 200_000_000;
/** The most Versions of one Showcase that may be pinned at once (decision 16: the file of a pin is kept past the newest ten). */
export const SHOWCASE_MAX_PINS = 3;
const NAME = /^[a-z][a-z0-9-]{0,38}$/;

/** Where a Version came from. A git source is only what the pipeline says or the CI system's token proves; short strings only. */
export type ShowcaseVersionSource =
  | { kind: "git"; repository: string; commit: string; ref: string; run?: string; actor?: string }
  | { kind: "cli" }
  | { kind: "rollback" };
/** One Version as its Partner reads it in a list: no plan, no file. */
export type ShowcaseVersionView = {
  seq: number; digest: string; state: "live" | "superseded" | "failed" | "held"; source: ShowcaseVersionSource; restoredFrom: number | null;
  provenance: "verified" | "stated"; appliedAt: string; runnerVersion: number | null; format: string; metaVersion: string | null; metaLabel: string | null;
  pinned: boolean; bundleKept: boolean; result: unknown;
};

const clip = (s: unknown, n: number): string => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, n);
const plain = (s: unknown, n: number): string | null => { const t = clip(s, n).trim(); return t === "" ? null : t; };

/** The source as it may be stored: known kinds only, every string clipped, nothing else carried over from the caller. */
export function cleanSource(source: ShowcaseVersionSource | undefined): ShowcaseVersionSource {
  if (source?.kind === "git") {
    const out: ShowcaseVersionSource = { kind: "git", repository: clip(source.repository, 200), commit: clip(source.commit, 64), ref: clip(source.ref, 200) };
    if (source.run) out.run = clip(source.run, 300);
    if (source.actor) out.actor = clip(source.actor, 80);
    return out;
  }
  return source?.kind === "rollback" ? { kind: "rollback" } : { kind: "cli" };
}

/** What a build job tells about the apply it has just ended. */
export type RecordVersionInput = {
  showcaseUuid: string; digest: string; runnerVersion: number; file: ExpandedShowcase; type: string; bytes: Uint8Array;
  state: "live" | "failed" | "held"; result?: unknown; source?: ShowcaseVersionSource; restoredFrom?: number | null; provenance?: "verified" | "stated"; by?: string | null;
};

/** The job's report as JSON when it is small enough to keep (the column holds 64 KB), else nothing. */
function resultOf(result: unknown): unknown {
  if (result === undefined) return null;
  const text = JSON.stringify(result);
  return text !== undefined && text.length <= 60_000 ? JSON.parse(text) : null;
}

/** Keeps a Version of a Showcase: the next number, the plan, the compressed file (once per digest) and the trimming of the history.
 * Only the service's Runner person may (the job). Answers the number. */
export async function recordShowcaseVersion(actor: InstallationActor, input: RecordVersionInput): Promise<number> {
  if (!isShowcaseRunnerActor(actor)) throw new Refused("Only the Showcase job records a Version.");
  const p = plan(input.file);
  const planJson = planText(p);
  const gz = gzipSync(input.bytes);
  const { data, error } = await db().rpc("showcase_version_record", {
    p_showcase: input.showcaseUuid, p_digest: input.digest, p_runner: input.runnerVersion, p_format: clip(input.file.format ?? SHOWCASE_FORMAT, 60),
    p_meta_version: plain(input.file.meta?.version, 200), p_meta_label: plain(input.file.meta?.label, 200), p_source: cleanSource(input.source),
    p_restored_from: input.restoredFrom ?? null, p_provenance: input.provenance ?? "verified", p_by: input.by ?? null,
    p_result: resultOf(input.result),
    p_plan: JSON.parse(planJson), p_state: input.state, p_bytes: `\\x${gz.toString("hex")}`, p_type: input.type, p_quota: SHOWCASE_VERSION_BUNDLE_QUOTA,
  });
  if (error) throw new Error("The Version could not be recorded.");
  return data as number;
}

/** The newest live Version's digest of a Showcase, so an apply of the same file records nothing. */
export async function liveVersionDigest(showcaseUuid: string): Promise<string | null> {
  const { data } = await db().from("showcase_versions").select("digest").eq("showcase_uuid", showcaseUuid).eq("state", "live").maybeSingle();
  return (data?.digest as string | undefined) ?? null;
}

/** The Showcase of the actor's own Partner, for a person who is a member of it (not an Installation Admin as such). */
async function ownShowcase(actor: ShowcaseServiceActor, name: unknown): Promise<{ id: string; partnerId: string }> {
  const { partner } = await showcaseGate(actor, "builder", "showcase:read");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  if (await partnersAreHosted()) {
    const { data: held } = await db().from("showcase_partner_people").select("role").eq("partner_id", partner.id).eq("person_id", actor.personId);
    if (!held?.length) throw new ShowcaseNotFound();
  }
  const { data } = await db().from("showcases").select("id").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return { id: data.id as string, partnerId: partner.id };
}

const COLUMNS = "seq, digest, state, source, restored_from, provenance, applied_at, runner_version, format, meta_version, meta_label, pinned, result";
const asView = (r: Record<string, unknown>, kept: Set<string>): ShowcaseVersionView => ({
  seq: r.seq as number, digest: r.digest as string, state: r.state as ShowcaseVersionView["state"], source: cleanSource(r.source as ShowcaseVersionSource),
  restoredFrom: (r.restored_from as number | null) ?? null, provenance: r.provenance as "verified" | "stated", appliedAt: r.applied_at as string,
  runnerVersion: (r.runner_version as number | null) ?? null, format: r.format as string, metaVersion: (r.meta_version as string | null) ?? null,
  metaLabel: (r.meta_label as string | null) ?? null, pinned: r.pinned === true, bundleKept: kept.has(r.digest as string), result: r.result ?? null,
});
const keptDigests = async (showcaseUuid: string): Promise<Set<string>> =>
  new Set(((await db().from("showcase_version_bundles").select("digest").eq("showcase_uuid", showcaseUuid)).data ?? []).map((r) => r.digest as string));

/** The Versions of one Showcase, newest first. */
export async function listShowcaseVersions(actor: ShowcaseServiceActor, name: string): Promise<ShowcaseVersionView[]> {
  const s = await ownShowcase(actor, name);
  const { data } = await db().from("showcase_versions").select(COLUMNS).eq("showcase_uuid", s.id).order("seq", { ascending: false }).limit(50);
  const kept = await keptDigests(s.id);
  return (data ?? []).map((r) => asView(r as Record<string, unknown>, kept));
}

/** One Version with its plan. A number that is not one, or not there, is "No such Showcase." as well. */
export async function getShowcaseVersion(actor: ShowcaseServiceActor, name: string, seq: unknown): Promise<ShowcaseVersionView & { plan: unknown }> {
  const s = await ownShowcase(actor, name);
  const n = typeof seq === "number" ? seq : /^[1-9]\d{0,8}$/.test(String(seq)) ? Number(seq) : NaN;
  if (!Number.isInteger(n) || n < 1) throw new ShowcaseNotFound();
  const { data } = await db().from("showcase_versions").select(`${COLUMNS}, plan`).eq("showcase_uuid", s.id).eq("seq", n).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  return { ...asView(data as Record<string, unknown>, await keptDigests(s.id)), plan: (data as Record<string, unknown>).plan ?? null };
}

/** The stored file of one Version, as it was uploaded (unpacked from its compressed copy). Refused in plain words when it is no
 * longer kept. Only the Partner's own people may read it. */
export async function getShowcaseVersionBundle(actor: ShowcaseServiceActor, name: string, seq: unknown): Promise<{ bytes: Uint8Array; contentType: string; digest: string }> {
  const version = await getShowcaseVersion(actor, name, seq);
  const s = await ownShowcase(actor, name);
  const { data } = await db().from("showcase_version_bundles").select("bytes, content_type").eq("showcase_uuid", s.id).eq("digest", version.digest).maybeSingle();
  if (!data) throw new Refused("The file of this Version is no longer kept. Its plan can still be read and compared.");
  const hex = String(data.bytes);
  const bytes = new Uint8Array(gunzipSync(Buffer.from(hex.startsWith("\\x") ? hex.slice(2) : hex, "hex"), { maxOutputLength: 5_200_000 }));
  return { bytes, contentType: data.content_type as string, digest: version.digest };
}
