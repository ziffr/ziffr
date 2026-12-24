// App Looks in a Pack (GLOSSARY: App Look, Pack; spec 0121): the shape of one look as a Starter Kit carries it, and the
// checks a file is held to. Only the shape is checked here (which colours read well is checked by Ziffr when a kit is
// shown and installed, so one look that fails is left out and the rest of the kit installs). Security: untrusted input.
import type { FormatCheck, Problem } from "./json-check.js";

/** The oldest Ziffr that reads ziffr.pack/6: a Pack of that format states a `ziffr` minimum. */
export const LOOKS_SINCE = "0.47";
/** The limits of one look in a Pack: the most variables per mode, the longest value, the longest name and JSON size. */
export const PACK_LOOK_LIMITS = { entries: 80, value: 200, name: 60, bytes: 12_000 } as const;

/** The variables of one look, for light and for dark, as they were given. */
export type PackLookFile = { light?: Record<string, string>; dark?: Record<string, string> };

const NAME = /^--[a-z0-9-]{1,40}$/;
const HIDDEN = /[\p{Cc}\p{Cf}]/u;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks the shape of one look: `light` and `dark` objects of CSS variables to short texts, and at least one. */
export function checkPackLookValue(value: unknown): FormatCheck<PackLookFile> {
  const problems: Problem[] = [];
  const bad = (path: string, message: string) => problems.push({ path, line: null, message });
  if (!isObject(value)) return { ok: false, problems: [{ path: "", line: null, message: "must be an object with “light” and “dark”." }] };
  if (Object.keys(value).some((k) => k !== "light" && k !== "dark")) bad("", "has only “light” and “dark”.");
  let count = 0;
  for (const mode of ["light", "dark"] as const) {
    const vars = value[mode];
    if (vars === undefined) continue;
    if (!isObject(vars)) { bad(mode, "must be an object of CSS variables."); continue; }
    const entries = Object.entries(vars);
    if (entries.length > PACK_LOOK_LIMITS.entries) bad(mode, `sets too many variables; at most ${PACK_LOOK_LIMITS.entries}.`);
    count += entries.length;
    for (const [name, v] of entries) {
      if (!NAME.test(name)) bad(mode, "names a variable that is not a CSS variable such as “--color-accent”.");
      else if (typeof v !== "string" || v.length > PACK_LOOK_LIMITS.value || HIDDEN.test(v)) bad(`${mode}.${name}`, `must be text of at most ${PACK_LOOK_LIMITS.value} characters, without hidden characters.`);
    }
  }
  if (!problems.length && count === 0) bad("", "sets nothing: give at least one variable.");
  return problems.length ? { ok: false, problems: problems.slice(0, 20) } : { ok: true, value: value as PackLookFile };
}

/** What the schema cannot say of a Pack's looks: that a name has no hidden characters, and is not used twice. */
export function checkLookNames(looks: { name?: unknown }[] | undefined, at: (path: string, message: string) => void) {
  const seen = new Set<string>();
  (looks ?? []).forEach((l, i) => {
    const name = String(l.name ?? "");
    if (HIDDEN.test(name) || !name.trim()) at(`contents.looks[${i}].name`, "has characters that cannot be shown, or nothing to read.");
    else if (seen.has(name.trim().toLowerCase())) at(`contents.looks[${i}].name`, "is used by another look of this Starter Kit.");
    seen.add(name.trim().toLowerCase());
  });
}
