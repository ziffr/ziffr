// A dry run of an apply (GLOSSARY: Showcase File, Showcase Version; spec 0102 decision 21): what an apply WOULD do, told without doing
// it. It checks the file as `check` does, works out its digest, does the Partner's quota arithmetic, runs the Runner's plan-only
// pass (which Workspaces would be built, rebuilt or left) and says in plain words what differs from the live Version.
// SECURITY: it writes nothing: no file is stored, no job takes the Showcase's one place, no Version or upload-log row is made, no
// builds-per-hour is used and nothing is audited as a change. It goes through the Partner's gate for a READ, so a key that may only
// read may ask; the words of the difference come from the Partner-only reads of Versions. The file is outside input and passes the
// same size and shape check as an upload. No network is used (spec 0101 decision 37).
import { digestOf, diffPlans, plan, type ShowcasePlan } from "@ziffr/showcase";
import { db } from "./db";
import { expectLiveRefusal, linkedRefusal, type ApplyAsk } from "./showcase-apply-guard";
import { checkBundleBytes, type BundleCheck } from "./showcase-api";
import { planShowcaseBuild } from "./showcase-runner";
import { assertDigestMatches, claimedDigestOf, heldSentence, heldShowcase, liveVersionSeq, quotaRefusal, refusal } from "./showcase-upload";
import { storedFile } from "./showcase-job";
import { getShowcaseVersion } from "./showcase-versions";
import type { ShowcaseServiceActor } from "./showcase-service";

/** What a dry run answers: the file's own mistakes, or what an apply would do (and what would stop it). */
export type ShowcaseDryRunResult =
  | { ok: false; check: BundleCheck }
  | {
    ok: true; wouldApply: boolean; refusals: string[]; fromStoredFile: boolean; digest: string; newVersion: boolean; live: number | null;
    workspaces: { slug: string; action: "built" | "rebuilt" | "unchanged" }[]; removed: string[]; changes: string[];
  };

/** The file a dry run looks at: the one sent with the request, or (when none is sent) the one already stored for the Showcase. */
export type DryRunFile = { bytes: Uint8Array; contentType: string | undefined; claimedDigest?: string | null };

/** A dry run that sends a file costs a compile, so it takes one of the Partner's uploads per hour (no budget of its own): counted and
 * logged in one locked step by the database. Fails closed: any error that is not the quota's own is a refusal too. */
async function spendDryRun(partner: { id: string; max_uploads_per_hour: number }): Promise<void> {
  const { error } = await db().rpc("showcase_dry_run_spend", { p_partner: partner.id, p_uploads_per_hour: partner.max_uploads_per_hour });
  if (error) throw refusal(error) ?? new Error("The dry run could not be counted.");
}

/** Tells what an apply of the file would do to this Showcase now. Changes nothing anywhere. */
export async function dryRunShowcase(actor: ShowcaseServiceActor, name: string, sent: DryRunFile | null, ask: ApplyAsk = {}): Promise<ShowcaseDryRunResult> {
  // A file that is sent costs a compile and an upload of the Partner's hour, so it takes the build scope; the stored file only reads.
  const h = await heldShowcase(actor, name, sent ? "showcase:build" : "showcase:read");
  let file, files, digest: string;
  if (sent) {
    await spendDryRun(h.partner);
    const claimed = claimedDigestOf(sent.claimedDigest);
    const result = checkBundleBytes(sent.bytes, sent.contentType);
    if (!result.ok || !result.expanded || !result.files) {
      return { ok: false, check: { ok: false, errors: result.errors, mistakes: result.mistakes, ignored: result.ignored, ...(result.summary ? { summary: result.summary } : {}) } };
    }
    file = result.expanded;
    files = result.files;
    digest = (await digestOf(files)).replace(/^sha256:/, "");
    assertDigestMatches(claimed, digest);
  } else {
    const stored = await storedFile(h.showcase.id);
    ({ file, files } = stored);
    digest = stored.digest;
  }
  // Too many Workspaces: answered before the plan-only compile, as an upload is refused before it is stored.
  const quota = await quotaRefusal(h, file.workspaces.length);
  if (quota && file.workspaces.length > h.partner.max_workspaces_per_showcase) {
    return { ok: true, wouldApply: false, refusals: [quota], fromStoredFile: !sent, digest: `sha256:${digest}`, newVersion: false, live: await liveVersionSeq(h.showcase.id), workspaces: [], removed: [], changes: [] };
  }
  // Everything else that would stop a real apply, each in its own sentence (never thrown: the point is to see them all).
  const refusals: string[] = [];
  const linked = linkedRefusal(h.showcase.sourceRepo, ask.source);
  if (linked) refusals.push(linked);
  const live = await liveVersionSeq(h.showcase.id);
  if (h.showcase.held) refusals.push(await heldSentence(h.showcase.id));
  const mismatch = expectLiveRefusal(ask.expectLive, live);
  if (mismatch) refusals.push(mismatch);
  if (quota) refusals.push(quota);
  const { count: running } = await db().from("showcase_jobs").select("id", { count: "exact", head: true }).eq("showcase_uuid", h.showcase.id).in("state", ["queued", "running"]);
  if (running) refusals.push("A job of this Showcase is still running or waiting. An apply would be refused until it finishes.");

  // Same clock as the job's build (noon of the day): the header's time is part of the digest, so a real `now` would call every Workspace rebuilt.
  const built = await planShowcaseBuild(h.showcase.showcaseId, file, { now: new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`), readFile: (p) => files.get(p) });
  const now: ShowcasePlan = plan(file);
  let changes = ["There is no Version yet; this would be the first."];
  let liveDigest: string | null = null;
  if (live !== null) {
    const was = await getShowcaseVersion(actor, name, live);
    liveDigest = was.digest.replace(/^sha256:/, "");
    changes = was.plan ? diffPlans(was.plan as ShowcasePlan, now) : ["The live Version has no plan to compare with."];
  }
  return {
    ok: true, wouldApply: refusals.length === 0, refusals, fromStoredFile: !sent, digest: `sha256:${digest}`, newVersion: liveDigest !== digest, live,
    workspaces: built.workspaces.map(({ slug, action }) => ({ slug, action })), removed: built.removed, changes,
  };
}
