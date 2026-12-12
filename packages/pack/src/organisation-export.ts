// The manifest of an Organisation Export (GLOSSARY: Organisation Export; spec 0111, ticket 5): the small file that lists the
// Workspace Exports an Organisation's move needs, each with its name, size, digest, counts and what was left out. It holds
// no value, no note, no address and no id of a row: a Workspace is told apart by a label, and the file is checked with a
// strict list of fields, so a field this reader does not know (a key, a secret, a person) is refused, never passed on.
// MIT, like the rest of this package: a program that reads an Organisation Export can check its manifest with this.

/** The format and version of the manifest. */
export const ORGANISATION_EXPORT_FORMAT = "ziffr.organisation-export/1";
/** The most Workspaces one manifest lists. */
export const ORGANISATION_EXPORT_MAX_WORKSPACES = 200;
/** The most a file may weigh: the same as one Workspace Export (200 MB compressed). */
export const ORGANISATION_EXPORT_MAX_FILE_BYTES = 200 * 1024 * 1024;
/** The kinds of things a Workspace's counts name, as the Workspace Export page counts them. */
export const ORGANISATION_EXPORT_COUNT_KEYS = ["group", "theme", "person", "metric", "dashboard", "deck", "workflow", "share"] as const;

/** What a Workspace file leaves out, said by kind and reason and how many, never by name. */
export type OrganisationExportLeftOut = { what: string; why: string; count: number };
/** One Workspace of the Organisation: its file in the archive and what the file holds. */
export type OrganisationExportWorkspace = {
  label: string; name: string; file: string; size: number; digest: string; partial: boolean;
  counts: Record<(typeof ORGANISATION_EXPORT_COUNT_KEYS)[number], number>; leftOut: OrganisationExportLeftOut[];
};
/** The manifest: written last in the archive, so a download that was cut off has none and is refused. */
export type OrganisationExportManifest = { format: typeof ORGANISATION_EXPORT_FORMAT; exportedAt: string; organisation: { name: string }; partial: boolean; workspaces: OrganisationExportWorkspace[] };

/** The result of checking a manifest: the manifest, or every problem found with where it is. */
export type OrganisationExportManifestCheck = { ok: true; manifest: OrganisationExportManifest } | { ok: false; problems: string[] };

const DIGEST = /^sha256:[0-9a-f]{64}$/;
/** The name of a Workspace file inside the archive (after `workspaces/`): a number and up to eight plain words, never a path. */
export const ORGANISATION_EXPORT_FILE = /^[0-9]{2,3}(-[a-z0-9]{1,40}){0,8}\.jsonl\.gz$/;
const LABEL = /^w[0-9]{1,3}$/;
// Text from the manifest is shown to a person: no control characters, and a size limit.
const PLAIN = /^[^\u0000-\u001f\u007f<>]+$/u;

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && [...v].length <= max && PLAIN.test(v);
const count = (v: unknown, max = 1_000_000_000): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;

/** Refuses a field this reader does not know, so nothing rides along unseen. */
function only(o: Record<string, unknown>, allowed: readonly string[], where: string, problems: string[]) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) problems.push(`${where}: the field “${k.slice(0, 40).replace(/[^\w .-]/g, "?")}” is not part of the format.`);
}

/** Checks an untrusted manifest (parsed JSON) against the format: strict fields, bounded sizes, and no two Workspaces with the same label or file. Never throws. */
export function checkOrganisationExportManifest(input: unknown): OrganisationExportManifestCheck {
  const problems: string[] = [];
  if (!isObject(input)) return { ok: false, problems: ["The manifest must be an object."] };
  only(input, ["format", "exportedAt", "organisation", "partial", "workspaces"], "manifest", problems);
  if (input.format !== ORGANISATION_EXPORT_FORMAT) problems.push(`format: must be “${ORGANISATION_EXPORT_FORMAT}”; a newer file needs a newer Ziffr.`);
  if (typeof input.exportedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(input.exportedAt) || Number.isNaN(Date.parse(input.exportedAt))) problems.push("exportedAt: must be a UTC time.");
  if (!isObject(input.organisation)) problems.push("organisation: must be an object.");
  else {
    only(input.organisation, ["name"], "organisation", problems);
    if (!text(input.organisation.name, 80)) problems.push("organisation.name: must be plain text of 1 to 80 characters.");
  }
  if (typeof input.partial !== "boolean") problems.push("partial: must be true or false.");
  const list = input.workspaces;
  if (!Array.isArray(list) || list.length === 0) problems.push("workspaces: must list at least one Workspace.");
  else if (list.length > ORGANISATION_EXPORT_MAX_WORKSPACES) problems.push(`workspaces: at most ${ORGANISATION_EXPORT_MAX_WORKSPACES} Workspaces.`);
  else {
    const labels = new Set<string>();
    const files = new Set<string>();
    let anyPartial = false;
    list.forEach((w, i) => {
      const at = `workspaces[${i}]`;
      if (!isObject(w)) return void problems.push(`${at}: must be an object.`);
      only(w, ["label", "name", "file", "size", "digest", "partial", "counts", "leftOut"], at, problems);
      if (typeof w.label !== "string" || !LABEL.test(w.label)) problems.push(`${at}.label: must look like “w1”.`);
      else if (labels.has(w.label)) problems.push(`${at}.label: used twice.`);
      else labels.add(w.label);
      if (!text(w.name, 80)) problems.push(`${at}.name: must be plain text of 1 to 80 characters.`);
      if (typeof w.file !== "string" || !ORGANISATION_EXPORT_FILE.test(w.file)) problems.push(`${at}.file: must be a plain file name such as “01-sales.jsonl.gz”.`);
      else if (files.has(w.file)) problems.push(`${at}.file: used twice.`);
      else files.add(w.file);
      if (!count(w.size, ORGANISATION_EXPORT_MAX_FILE_BYTES) || w.size === 0) problems.push(`${at}.size: must be a whole number of bytes, at most ${ORGANISATION_EXPORT_MAX_FILE_BYTES.toLocaleString("en")}.`);
      if (typeof w.digest !== "string" || !DIGEST.test(w.digest)) problems.push(`${at}.digest: must be “sha256:” and 64 hex digits.`);
      if (typeof w.partial !== "boolean") problems.push(`${at}.partial: must be true or false.`);
      else if (w.partial) anyPartial = true;
      if (!isObject(w.counts)) problems.push(`${at}.counts: must be an object.`);
      else {
        only(w.counts, ORGANISATION_EXPORT_COUNT_KEYS, `${at}.counts`, problems);
        for (const k of ORGANISATION_EXPORT_COUNT_KEYS) if (!count(w.counts[k])) problems.push(`${at}.counts.${k}: must be a whole number, 0 or more.`);
      }
      if (!Array.isArray(w.leftOut) || w.leftOut.length > 50) problems.push(`${at}.leftOut: must be a list of at most 50.`);
      else w.leftOut.forEach((l, j) => {
        if (!isObject(l)) return void problems.push(`${at}.leftOut[${j}]: must be an object.`);
        only(l, ["what", "why", "count"], `${at}.leftOut[${j}]`, problems);
        if (!text(l.what, 80) || !text(l.why, 300) || !count(l.count)) problems.push(`${at}.leftOut[${j}]: needs what, why and a count.`);
      });
      if (w.partial === false && Array.isArray(w.leftOut) && w.leftOut.length) problems.push(`${at}.partial: must be true when something is left out.`);
    });
    if (typeof input.partial === "boolean" && input.partial !== anyPartial) problems.push("partial: must be true exactly when a Workspace is partial.");
  }
  return problems.length ? { ok: false, problems: problems.slice(0, 50) } : { ok: true, manifest: input as unknown as OrganisationExportManifest };
}
