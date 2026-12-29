"use server";
// Upload and check errors on the Showcase Partner's screen (GLOSSARY: Showcase File, Showcase Builder, Showcase Partner; spec 0101
// ticket 13, decision 43). A Builder sends a zip or a JSON bundle, reads every mistake with its path, or stores it and starts the
// build, then follows the job. Everything here only calls the core, which gates the person's role in the Partner on every call, runs
// the same check as the API (`checkBundleBytes`), keeps the Partner's quotas and hourly limits and refuses another Partner's
// Showcase with the same answer as a missing one. SECURITY: the file is outside input. Its size is capped before it is read, its
// kind is decided by the bytes (the core sniffs a zip), never by its name or type, and the Partner's id and the Showcase name from
// the form are requests the core checks again. What comes back is the kit's own sentences as data: the page shows them as text.
import { Refused } from "@ziffr/core/actor";
import { StaleSignIn } from "@ziffr/core/installation-admins";
import { checkShowcaseBundle, SHOWCASE_BODY_BYTES, type BundleCheck } from "@ziffr/core/showcase-api";
import { ShowcaseNotFound, assertShowcaseChangeIsRecent } from "@ziffr/core/showcase-service";
import { ShowcaseRefused } from "@ziffr/core/showcase-switch";
import { admitShowcaseSessionCheck, getShowcaseJob, queueShowcaseJob, uploadShowcase, type ShowcaseJobView } from "@ziffr/core/showcase-upload";
import { partnerActor } from "@/lib/showcase-partner";

/** The most bytes the browser may send: the server-action body limit (next.config.ts, 4 MB) leaves no room for more. */
const BROWSER_UPLOAD_BYTES = Math.min(SHOWCASE_BODY_BYTES, 3_900_000);
/** The most check lines one answer carries; the rest are counted, not sent. */
const MOST_LINES = 50;

/** One mistake, as the page shows it: where, what, and how to fix it. */
type MistakeLine = { path: string; message: string; fix: string; allowed?: string };
/** What the upload form shows afterwards. `job` is set when a build was queued. */
export type UploadState = { error?: string; message?: string; lines?: MistakeLine[]; more?: number; job?: { id: string; showcase: string } };
/** The job as the page follows it. */
export type JobState = { id: string; showcase: string; state: ShowcaseJobView["state"]; step: string; done: number; total: number; error: string | null } | { failure: string };

/** Turns a check into plain lines, the file's mistakes and the bundle's own, capped. */
function linesOf(check: BundleCheck): Pick<UploadState, "lines" | "more"> {
  const all: MistakeLine[] = [
    ...check.errors.map((e) => ({ path: e.path ?? "the file", message: e.message, fix: e.fix })),
    ...check.mistakes.map((m) => ({ path: m.path, message: m.message, fix: m.fix, ...(m.allowed?.length ? { allowed: m.allowed.slice(0, 12).join(", ") } : {}) })),
  ];
  return { lines: all.slice(0, MOST_LINES), more: Math.max(0, all.length - MOST_LINES) };
}

/** The refusals the core words for people; anything else is told as "went wrong", never with its text. */
function plain(e: unknown): string {
  if (e instanceof Refused || e instanceof StaleSignIn || e instanceof ShowcaseRefused || e instanceof ShowcaseNotFound) return e.message;
  return "That did not work. Try again in a moment.";
}

/** Checks the chosen file (intent "check") or stores it and queues the build (intent "build"). */
export async function uploadShowcaseAction(_: UploadState, fd: FormData): Promise<UploadState> {
  const actor = await partnerActor(fd.get("partner"));
  if (!actor) return { error: "Sign in to do this." };
  const file = fd.get("file");
  const name = String(fd.get("name") ?? "");
  const intent = fd.get("intent");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file first." };
  if (file.size > BROWSER_UPLOAD_BYTES) return { error: "That file is too big for the browser (3.9 MB). Send it with the Showcase command, which takes up to 5 MB." };
  if (intent !== "check" && intent !== "build") return { error: "Choose Check or Check and build." };
  try {
    if (intent === "build") await assertShowcaseChangeIsRecent(actor);
    // A check costs a compile and has no key to count it: one limit an hour per person, before the file is read.
    if (intent === "check") await admitShowcaseSessionCheck(actor);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (intent === "check") {
      const check = await checkShowcaseBundle(actor, bytes);
      return check.ok ? { message: "No mistakes. The file is ready to build." } : { error: "The file has mistakes.", ...linesOf(check) };
    }
    const stored = await uploadShowcase(actor, name, bytes, undefined);
    if (!stored.ok) return { error: "The file has mistakes, so nothing was stored.", ...linesOf(stored.check) };
    const job = await queueShowcaseJob(actor, name, "apply");
    return { message: stored.status === "unchanged" ? "This file is already stored. Building it again." : "Stored. Building now.", job: { id: job.id, showcase: name } };
  } catch (e) {
    return { error: plain(e) };
  }
}

/** The state of one build job of the Partner, for the page that follows it. Another Partner's job is the same answer as none. */
export async function jobStateAction(partner: string, jobId: string): Promise<JobState> {
  const actor = await partnerActor(partner);
  if (!actor) return { failure: "Sign in to do this." };
  try {
    const j = await getShowcaseJob(actor, String(jobId));
    return { id: j.id, showcase: j.showcase, state: j.state, step: j.progress.step, done: j.progress.done, total: j.progress.total, error: j.error };
  } catch (e) {
    return { failure: plain(e) };
  }
}
