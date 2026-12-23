// First-run honesty for the Automation Templates (GLOSSARY: Automation Template, Feed; spec 0130 decision 6). Each template
// in docs/automations/feed-templates.json says whether it ever ran against a real account (`tried`) and carries the hash of
// the file as shipped (`hash`, written by scripts/automation-templates/steps-docs.mjs). The line a guide, the screen after
// a download and the email show is made here from those two and nothing else, so a template that changed after its trial
// stops claiming the trial. Pure and written so that Node can run it as it is (the script imports it). No secrets.

/** What one real run found: "partly" is for a run that covered only a part of the template. */
export type TriedResult = "worked" | "worked with changes" | "partly";

/** A real run of a template: when, against what, which version of the file (null when the version was not recorded), what came out. */
export type Tried = { on: string; against: string; templateHash: string | null; result: TriedResult; note: string };

/** What the index holds for one template: the hash of the shipped file (null where there is no file to hash) and the trial. */
export type TriedEntry = { hash: string | null; tried: Tried | null };

/** The results a trial may have. */
export const TRIED_RESULTS: TriedResult[] = ["worked", "worked with changes", "partly"];

/** Whether the trial was of this very version, of an earlier one, or there is none. */
export function triedState(e: TriedEntry): "none" | "current" | "earlier" {
  if (!e.tried) return "none";
  return e.hash !== null && e.tried.templateHash === e.hash ? "current" : "earlier";
}

/** The one honest sentence about trials of a template, with the note of what the trial found. */
export function triedText(e: TriedEntry): string {
  const t = e.tried;
  const note = t?.note ? ` ${t.note}` : "";
  switch (triedState(e)) {
    case "none":
      return "Not yet tried against a real account. It is tested against recorded answers only.";
    case "current":
      return `Tried on ${t!.on} against ${t!.against}: ${t!.result}.${note}`;
    default:
      return `An earlier version was tried on ${t!.on} against ${t!.against}. This version has not been.${note}`;
  }
}

/** The paragraph a guide carries between its marker lines. */
export function triedBlock(e: TriedEntry): string {
  return triedText(e);
}

/** The marker lines around the generated trial paragraph of a guide. */
export const TRIED_MARKS = {
  /** The opening marker line for one template's paragraph. */
  start: (key: string) => `<!-- tried:start ${key} (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->`,
  end: "<!-- tried:end -->",
};

/** What is wrong with a trial claim's shape, or null: a day, a hash of 12 hex characters or null, a known result, a system named. */
export function triedProblem(e: TriedEntry): string | null {
  const t = e.tried;
  if (!t) return null;
  if (e.hash === null) return "has no file to hash, so it cannot carry a trial";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.on) || Number.isNaN(Date.parse(t.on))) return `"on" is not a day (${t.on})`;
  if (t.templateHash !== null && !/^[0-9a-f]{12}$/.test(t.templateHash)) return "templateHash is not 12 hex characters or null";
  if (!TRIED_RESULTS.includes(t.result)) return `result "${t.result}" is not one of ${TRIED_RESULTS.join(", ")}`;
  if (!t.against.trim()) return "against names no system";
  return null;
}
