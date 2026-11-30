// Where a Pack Draft's publishing stands, in words (spec 0073, ticket 9; GLOSSARY: Pack Draft, Hand-over). Everything
// the Marketplace said is another service's text: shown as plain text, never as a link or markup.
import type { PackDraftStatus } from "@ziffr/core/pack-draft-status";

const NAMES: Record<PackDraftStatus["state"], string> = {
  "waiting-for-person": "Waiting for you",
  "waiting-for-signer": "Waiting",
  "waiting-for-release": "Waiting for release",
  held: "Taking a closer look",
  refused: "Refused",
  published: "Live",
  withdrawn: "Withdrawn",
  expired: "Expired",
};

/** The one state a draft shows: "Draft" until it was handed over. */
export const publishStateName = (status: PackDraftStatus | null) => (status ? NAMES[status.state] ?? "Draft" : "Draft");

/** Whether asking the Marketplace again can still show something new. */
export const mayStillChange = (status: PackDraftStatus | null) => !!status && status.state !== "refused" && status.state !== "expired";

/** What goes with a state: the version it is about, what to do, and what the Marketplace said of it. */
export function PublishDetails({ status }: { status: PackDraftStatus }) {
  const version = `Version ${status.version}`;
  return (
    <div className="space-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {status.state === "waiting-for-person" && <p>{version}: confirm it with your code in the Marketplace window. One nobody confirms is dropped after an hour.</p>}
      {status.state === "waiting-for-signer" && <p>{version} is confirmed and waits for the Marketplace to sign it.</p>}
      {status.state === "waiting-for-release" && (
        <>
          <p>{version}. One more step: release on GitHub. Check there that name, version and this fingerprint are the same:</p>
          <p className="fig break-all">{status.fingerprint}</p>
        </>
      )}
      {status.state === "held" && (
        <>
          <p>{version} is not listed yet. The Marketplace says why:</p>
          <ul className="list-disc pl-5">{status.reasons?.map((reason, i) => <li key={i}>{reason}</li>)}</ul>
        </>
      )}
      {status.state === "refused" && (
        <>
          <p>{version} was not published. Change the draft, then publish again. What was found:</p>
          <ul className="list-disc pl-5">{status.findings?.map((f, i) => <li key={i}>{f.path ? `${f.path}: ` : ""}{f.message}{f.line ? ` (line ${f.line})` : ""}</li>)}</ul>
        </>
      )}
      {status.state === "published" && <p>{version} is listed on the Marketplace.</p>}
      {status.state === "withdrawn" && <p>{version} was withdrawn. {status.reason}</p>}
      {status.state === "expired" && <p>{version} was not confirmed in time. Publish again.</p>}
      {status.unknown && <p>The Marketplace says it does not know this Hand-over. This is what it said last.</p>}
    </div>
  );
}
