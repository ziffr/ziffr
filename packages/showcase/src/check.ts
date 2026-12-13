// `check` of a Showcase File (GLOSSARY: Showcase File; spec 0098 A4 and A8): every mistake at once, each with the path
// in the file, a plain sentence, what would be allowed, a suggested fix and, for a name outside the vocabulary, "did you
// mean". A file is untrusted input (AGENTS.md rule 4): sizes, counts, ids, addresses and logos are bounded; nothing that
// looks like a token, key, password or webhook address is accepted anywhere; nothing in it is run. Pure: files such as
// logos are read through a function the caller gives.
import type { ZodType } from "zod";
import { COVERAGE_PATH, ExpandedFileSchema, formulaOfferedRefs, isCalculatedOverOffered, isOfferedRef, widgetMetricNames, type ExpandedShowcase } from "./format.js";
import { expandLoops, type Mistake, type Origin } from "./expand.js";
import { lineOfPath, readJsonText } from "./json-text.js";
import { PACK_CATALOG } from "./catalog.generated.js";
import { CATALOG_KEYS, LIMITS, OFFERED_WIDGET_VIEWS, PACK_IDS, STANDARD_THEMES, WORKSPACE_LIMIT } from "./vocabulary.js";
import { defaultOwner, metricOwner, resolveShares } from "./owners.js";
import { didYouMean, quoted } from "./words.js";

export type { Mistake } from "./expand.js";

/** What `check` is given besides the text. */
export type CheckOptions = {
  /** The most Workspaces the file may make (the Installation Setting of the Showcase Installation). Default 50. */
  workspaceLimit?: number;
  /** Reads a file of the folder by its path, such as logo/fund.png; undefined when there is none. Without it, logo files are not looked for. */
  readFile?: (path: string) => Uint8Array | undefined;
};

/** The outcome: whether the file passed, every mistake, and the file with loops applied when it could be read. */
export type CheckResult = { ok: boolean; mistakes: Mistake[]; /** Things worth a look that never fail the check: a Metric with no stated arrival, an open question without a guess. */ warnings: Mistake[]; expanded?: ExpandedShowcase };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const listOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObject) : []);
/** A name from the file as shown in a message: at most 80 characters, so a huge one cannot blow up a message. */
/** Most mistakes one check lists; the rest are counted in one line. */
const MAX_MISTAKES_SHOWN = 200;
const s80 = (v: unknown): string => { const t = String(v).replace(/[\u0000-\u001f\u007f]/g, " "); return t.length > LIMITS.name ? `${t.slice(0, LIMITS.name)}...` : t; };
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
/** A value as a string, or undefined when it is none. */
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** A zod path as written in this kit: workspaces[2].metrics[0].shape. */
function pathText(path: readonly (string | number | symbol)[]): string {
  return path.map((p, i) => (typeof p === "number" ? `[${p}]` : `${i === 0 ? "" : "."}${s80(p)}`)).join("");
}

function getAt(root: unknown, path: readonly (string | number | symbol)[]): unknown {
  let at = root;
  for (const p of path) {
    if (Array.isArray(at) && typeof p === "number") at = at[p];
    else if (isObject(at) && typeof p === "string") at = at[p];
    else return undefined;
  }
  return at;
}

/** The keys an object of the schema may have, found by walking the schema along the path. */
function keysAt(schema: ZodType, path: readonly (string | number | symbol)[]): string[] {
  let at: any = schema; // eslint-disable-line @typescript-eslint/no-explicit-any -- walking Zod's own structure
  for (const p of path) {
    while (at?.unwrap && !at.shape && !at.element) at = at.unwrap();
    if (typeof p === "number") at = at?.element;
    else at = at?.shape?.[String(p)];
    if (!at) return [];
  }
  while (at?.unwrap && !at.shape) at = at.unwrap();
  return at?.shape ? Object.keys(at.shape) : [];
}

type Issue = { code: string; path: (string | number | symbol)[]; message: string; [k: string]: unknown };

/** One schema issue as a Mistake. `here` is the value the issue is about; `shown` the path to name (where the file says it). */
function fromIssue(issue: Issue, here: unknown, schema: ZodType, shown: readonly (string | number | symbol)[] = issue.path): Mistake[] {
  const path = pathText(shown);
  const where = path === "" ? "The file" : `“${path}”`;
  switch (issue.code) {
    case "invalid_value": {
      const allowed = ((issue.values as unknown[]) ?? []).map(String);
      const dym = didYouMean(here, allowed);
      return [{ path, message: `${where} is ${typeof here === "string" ? `“${s80(here)}”` : "not a value"}, which is not one of the allowed values.`, allowed, ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${dym}”.` : `Use one of: ${quoted(allowed)}.` }];
    }
    case "unrecognized_keys": {
      const known = keysAt(schema, issue.path);
      return ((issue.keys as string[]) ?? []).slice(0, 50).map((k) => {
        const dym = didYouMean(k, known);
        return { path: path ? `${path}.${s80(k)}` : s80(k), message: `“${s80(k)}” is not a field ${path === "" ? "of a Showcase File" : `of ${path}`}.`, allowed: known, ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Rename it to “${dym}”, or remove it.` : "Remove it; the format has no such field." };
      });
    }
    case "invalid_type": {
      const expected = String(issue.expected);
      if (here === undefined) return [{ path, message: `${where} is required but missing.`, fix: `Add it as ${expected === "array" ? "a list" : expected === "object" ? "an object" : `a ${expected}`}.` }];
      const got = Array.isArray(here) ? "a list" : here === null ? "null" : `a ${typeof here}`;
      return [{ path, message: `${where} must be a ${expected}, not ${got}.`, fix: `Write it as a ${expected}.` }];
    }
    case "too_small":
    case "too_big": {
      const big = issue.code === "too_big";
      const bound = String(big ? issue.maximum : issue.minimum);
      const origin = String(issue.origin);
      const unit = origin === "array" ? "items" : origin === "string" ? "characters" : "";
      const size = Array.isArray(here) ? here.length : typeof here === "string" ? here.length : here;
      return [{ path, message: `${where} is ${origin === "number" ? String(size) : `${size} ${unit}`}, ${big ? "more" : "fewer"} than the ${big ? "most" : "least"} allowed (${bound}).`, limit: `${big ? "at most" : "at least"} ${bound}${unit ? " " + unit : ""}`, fix: big ? (origin === "number" ? `Use ${bound} or less.` : `Cut it down to ${bound} ${unit} or fewer.`) : origin === "number" ? `Use ${bound} or more.` : `Give it at least ${bound} ${unit}.` }];
    }
    case "invalid_format":
      return [{ path, message: `${where} must be ${issue.message.replace(/^Invalid string: must match pattern .*/, "written in the form the format asks for")}.`, limit: String(issue.message), fix: "Rewrite it in that form." }];
    default:
      return [{ path, message: `${where}: ${issue.message}`, fix: "Correct it as the sentence says." }];
  }
}

const SECRET_KEYS = /^(password|passwd|secret|client_?secret|token|access_?token|api_?key|access_?key|private_?key|webhook(_?url)?|authorization)$/i;
const SECRET_VALUES: [RegExp, string][] = [
  [/xox[abpors]-[A-Za-z0-9-]{8,}/, "a Slack token"],
  [/\bsk-[A-Za-z0-9_-]{16,}/, "an API key"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/, "a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS key"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "a signed token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY/, "a private key"],
  [/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{16,}/, "an Authorization header"],
  [/https?:\/\/[^\s/]*:[^\s/@]+@/, "an address with a password in it"],
  [/https?:\/\/[^\s]*(?:hooks?\.|webhook|\/hooks\/|\/services\/T[A-Z0-9]+\/B)/i, "a webhook address"],
  [/\bzk_[0-9a-f]{12}_[A-Za-z0-9_-]{16,}/, "a Feed Key or an Access Key"],
  [/\b[A-Za-z0-9_-]{40,}\b/, "a long unbroken string that looks like a key"],
];

/** Adds a mistake for every credential-named key and every secret-shaped text inside a value (also used for the repository config). */
export function secrets(v: unknown, path: string, out: Mistake[]): void {
  if (typeof v === "string") {
    for (const [re, what] of SECRET_VALUES) {
      if (re.test(v)) { out.push({ path, message: `“${path}” looks like ${what}. A Showcase File never holds a secret.`, fix: "Remove it. Say only which connection is wanted (a Connector's `kind`); a person makes the connection and keys stay out of the folder." }); return; }
    }
  } else if (Array.isArray(v)) v.forEach((x, i) => secrets(x, `${path}[${i}]`, out));
  else if (isObject(v)) {
    for (const [k, x] of Object.entries(v)) {
      const p = path ? `${path}.${k}` : k;
      if (SECRET_KEYS.test(k)) out.push({ path: p, message: `“${p}” is named like a credential (${k}). A Showcase File never holds a secret.`, fix: "Remove it; keys and passwords stay out of the folder." });
      else secrets(x, p, out);
    }
  }
}

function logoProblem(bytes: Uint8Array, path: string): string | undefined {
  const png = bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (bytes.length > LIMITS.logoBytes) return `is ${bytes.length.toLocaleString("en")} bytes; a logo may weigh at most ${LIMITS.logoBytes.toLocaleString("en")}.`;
  if (!png && !jpeg) return "is not a PNG or JPEG: its first bytes say otherwise (an SVG or another picture is not accepted).";
  if (/\.png$/.test(path) && !png) return "has the ending .png but is not a PNG.";
  if (/\.jpe?g$/.test(path) && !jpeg) return "has the ending .jpg but is not a JPEG.";
  return undefined;
}

/** The `{…}` references of Derived formulas that are not the id of a Metric of the Workspace (the Runner turns each id into the stored
 * slug, so a name or another Workspace's Metric makes `apply` fail), each once per formula, with the id it probably means. */
function wrongFormulaRefs(metrics: Record<string, unknown>[], ids: Set<string>): { at: number; ref: string; dym?: string }[] {
  const out: { at: number; ref: string; dym?: string }[] = [];
  const idList = [...ids];
  const guessed = new Map<string, string | undefined>();
  for (const [at, m] of metrics.entries()) {
    if (typeof m.formula !== "string" || m.key) continue;
    const refs = [...new Set([...m.formula.matchAll(/\{([^{}]*)\}/g)].map((x) => x[1]).filter((r) => !ids.has(r) && !r.includes("/")))];
    for (const ref of refs) {
      // Only the first mistakes are listed (MAX_MISTAKES_SHOWN), so later ones are not worked out; a word is guessed once.
      if (out.length >= MAX_MISTAKES_SHOWN) return out;
      if (!guessed.has(ref)) {
        const byName = metrics.find((x) => typeof x.id === "string" && typeof x.name === "string" && x.name.toLowerCase() === ref.toLowerCase());
        guessed.set(ref, (byName?.id as string | undefined) ?? didYouMean(ref, idList));
      }
      out.push({ at, ref, dym: guessed.get(ref) });
    }
  }
  return out;
}

/** The checks that need more than one field: references, uniqueness, combinations. Tolerates a file that is wrong in shape. */
function semantic(doc: unknown, origins: Origin[], opts: CheckOptions, out: Mistake[], schemaFailed: boolean): void {
  if (!isObject(doc)) return;
  // A file the schema already refused may hold lists far past their limits: walk each only up to its limit, so a hostile
  // file costs bounded work (AGENTS.md rule 4). The schema reports the limit itself.
  const list = (v: unknown, max?: number): Record<string, unknown>[] => (schemaFailed && max !== undefined ? listOf(v).slice(0, max) : listOf(v));
  const wsPath = (k: number, rest: string) => {
    const o = origins[k];
    return o && o.item !== undefined ? `workspaces[${o.source}].workspace${rest}` : `workspaces[${o?.source ?? k}]${rest}`;
  };
  const suffix = (k: number) => (origins[k]?.item !== undefined ? ` (when ${origins[k].as} is “${s80(origins[k].slug)}”)` : "");
  const add = (k: number, rest: string, m: Omit<Mistake, "path">) => out.push({ path: wsPath(k, rest), ...m, message: m.message + suffix(k) });

  const themes = list(doc.themes, LIMITS.themes);
  const themeNames = new Set<string>();
  themes.forEach((t, i) => {
    const n = typeof t.name === "string" ? t.name : undefined;
    if (n && themeNames.has(n)) out.push({ path: `themes[${i}].name`, message: `Two Themes are called “${s80(n)}”.`, fix: "Give each Theme its own name." });
    if (n) themeNames.add(n);
    if (isObject(t.fonts) && typeof t.fontSet === "string") out.push({ path: `themes[${i}].fonts`, message: "A Theme names both `fonts` and `fontSet`.", fix: "Keep one: `fontSet` for three fonts at once, `fonts` to name each." });
    if (typeof t.logo === "string" && opts.readFile) {
      const bytes = opts.readFile(t.logo);
      if (!bytes) out.push({ path: `themes[${i}].logo`, message: `The logo file “${s80(t.logo)}” is not in the folder.`, fix: "Put the PNG or JPEG there, or remove `logo`." });
      else { const p = logoProblem(bytes, t.logo); if (p) out.push({ path: `themes[${i}].logo`, message: `The logo “${s80(t.logo)}” ${p}`, limit: `PNG or JPEG, at most ${LIMITS.logoBytes.toLocaleString("en")} bytes`, fix: "Use a smaller PNG or JPEG." }); }
    }
  });

  const workspaces = list(doc.workspaces, LIMITS.workspaces);
  const limit = opts.workspaceLimit ?? WORKSPACE_LIMIT;
  if (workspaces.length > limit) out.push({ path: "workspaces", message: `The file makes ${workspaces.length} Workspaces; this Installation allows ${limit}.`, limit: `at most ${limit}`, fix: `Cut the list (or the loop's list) to ${limit} or fewer.` });
  const slugs = workspaces.map((w) => (typeof w.slug === "string" ? w.slug : ""));
  const slugSet = new Set(slugs.filter(Boolean));
  let totalMetrics = 0;
  // What each Workspace of the file holds and offers, for the offered references of widgets (spec 0100 decision 17).
  const metricIdsOf = new Map(workspaces.map((x) => [String(x.slug), new Set(list(x.metrics, LIMITS.metricsPerWorkspace).map((m) => String(m.id)))]));
  const offeredTo = (from: string, to: string): Set<string> => new Set(list(workspaces.find((x) => x.slug === from)?.offers, LIMITS.offersPerWorkspace).filter((o) => strings(o.to).includes(to)).flatMap((o) => strings(o.metrics))); const { calcAllowedTo, calculatedIn, periodOfIn } = calculatedFacts(workspaces, list);
  workspaces.forEach((w, k) => {
    if (slugs[k] && slugs.indexOf(slugs[k]) !== k) add(k, ".slug", { message: `Two Workspaces have the slug “${s80(slugs[k])}”.`, fix: "Give each Workspace its own slug." });
    if (typeof w.timeZone === "string") {
      let valid = true;
      try { new Intl.DateTimeFormat("en", { timeZone: w.timeZone }); } catch { valid = false; }
      if (!valid) add(k, ".timeZone", { message: `“${s80(w.timeZone)}” is not a time zone.`, fix: "Use an IANA name such as Europe/Berlin or America/New_York." });
    }
    if (typeof w.theme === "string" && !themeNames.has(w.theme) && !(STANDARD_THEMES as readonly string[]).includes(w.theme)) {
      const allowed = [...themeNames, ...STANDARD_THEMES];
      const dym = didYouMean(w.theme, allowed);
      add(k, ".theme", { message: `The Theme “${s80(w.theme)}” is neither one of this file's Themes nor a standard Theme.`, allowed, ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Theme of the file's `themes`, or a standard one." });
    }

    // Metrics
    const metrics = list(w.metrics, LIMITS.metricsPerWorkspace);
    totalMetrics += metrics.length;
    const ids = new Set<string>();
    metrics.forEach((m, i) => {
      const at = `.metrics[${i}]`;
      const id = typeof m.id === "string" ? m.id : undefined;
      if (id && ids.has(id)) add(k, `${at}.id`, { message: `Two Metrics of this Workspace have the id “${s80(id)}”.`, fix: "Give each Metric its own id." });
      if (id) ids.add(id);
      const key = typeof m.key === "string" ? m.key : undefined;
      const pack = typeof m.pack === "string" ? m.pack : undefined;
      if (pack && !key) add(k, `${at}.pack`, { message: "A Metric names a Pack but no `key`.", fix: "Add the Catalog `key` the Pack offers, or remove `pack`." });
      if (pack && key && PACK_CATALOG[pack] && !PACK_CATALOG[pack].metrics.includes(key) && CATALOG_KEYS.includes(key)) {
        const own = PACK_CATALOG[pack].metrics;
        const dym = didYouMean(key, own);
        add(k, `${at}.key`, { message: `The Pack “${s80(pack)}” has no Catalog entry “${s80(key)}”.`, allowed: own, ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : `Use one of the Pack's entries, or remove \`pack\` to take “${s80(key)}” from whichever Pack has it.` });
      }
      if (!key && typeof m.name !== "string") add(k, `${at}.name`, { message: "A declared Metric (one with no `key`) needs a `name`.", fix: "Add a name, or give a Catalog `key`." });
      if (key) for (const f of ["unit", "period", "polarity", "aggregation", "formula"] as const) {
        if (m[f] !== undefined) add(k, `${at}.${f}`, { message: `“${s80(f)}” is for a declared Metric; this one takes it from the Catalog entry “${s80(key)}”.`, fix: `Remove “${s80(f)}”, or remove \`key\` to declare the Metric yourself.` });
      }
      if (m.values !== undefined && (m.shape !== undefined || m.level !== undefined || m.from !== undefined || m.to !== undefined)) add(k, `${at}.values`, { message: "A Metric has literal `values` and also a `shape`, `level`, `from` or `to`.", fix: "Keep `values` alone, or remove it and let the shape make the numbers." });
      if (m.level !== undefined && (m.from !== undefined || m.to !== undefined)) add(k, `${at}.level`, { message: "A Metric has `level` and also `from` or `to`.", fix: "Use `level` (about where it sits) or `from` and `to` (where it starts and ends)." });
      if ((m.from === undefined) !== (m.to === undefined)) add(k, `${at}.${m.from === undefined ? "from" : "to"}`, { message: "`from` and `to` go together; one is missing.", fix: "Give both, or use `level`." });
    });
    for (const f of wrongFormulaRefs(metrics, ids)) add(k, `.metrics[${f.at}].formula`, { message: `The formula names “${s80(f.ref)}”, which is not the id of a Metric of this Workspace. A formula names a Metric by its \`id\`, not by its name.`, allowed: [...ids].slice(0, 60), ...(f.dym ? { didYouMean: f.dym } : {}), fix: f.dym ? `Write {${s80(f.dym)}}.` : "Write the `id` of another Metric of this Workspace in braces, such as {revenue}." });

    // People and Groups
    const peopleIds = new Set<string>();
    const emails = new Set<string>();
    list(w.people, LIMITS.peoplePerWorkspace).forEach((p, i) => {
      const id = typeof p.id === "string" ? p.id : undefined;
      if (id && peopleIds.has(id)) add(k, `.people[${i}].id`, { message: `Two people of this Workspace have the id “${s80(id)}”.`, fix: "Give each person their own id." });
      if (id) peopleIds.add(id);
      const email = typeof p.email === "string" ? p.email.toLowerCase() : undefined;
      if (email && emails.has(email)) add(k, `.people[${i}].email`, { message: `Two people have the address “${s80(email)}”.`, fix: "Give each person their own address." });
      if (email) emails.add(email);
    });
    list(w.groups, LIMITS.groupsPerWorkspace).forEach((g, i) => strings(g.members).forEach((m, j) => {
      if (!peopleIds.has(m)) { const dym = didYouMean(m, [...peopleIds]); add(k, `.groups[${i}].members[${j}]`, { message: `The Group has the member “${s80(m)}”, who is not one of this Workspace's people.`, allowed: [...peopleIds], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a person of `people`, or add the person." }); }
    }));
    const calcIds = calculatedIds(metrics); for (const [at, pr] of calculatedWorkspaceProblems(metrics, calcIds, { slug: String(slugs[k]), slugSet, metricIdsOf, offeredTo, calcAllowedTo, calculatedIn, accepts: w.acceptsOffers === true, periodOfIn })) add(k, at, pr);
    const metricRef = (id: unknown, rest: string) => {
      if (typeof id === "string" && calcIds.has(id) && !isOfferedRef(id)) add(k, rest, calculatedMention(id, rest));
      else if (typeof id === "string" && isOfferedRef(id)) add(k, rest, { message: `“${s80(id)}” is an offered reference, which only a widget of a Dashboard or Deck may use here.`, fix: "Name a Metric id of this Workspace's `metrics`." });
      else if (typeof id === "string" && !ids.has(id)) {
        const dym = didYouMean(id, [...ids]);
        add(k, rest, { message: `“${s80(id)}” is not a Metric of this Workspace.`, allowed: [...ids], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Metric id of this Workspace's `metrics`." });
      }
    };
    for (const [field, label] of [["dashboards", "Dashboard"], ["decks", "Deck"]] as const) {
      list(w[field], field === "dashboards" ? LIMITS.dashboardsPerWorkspace : LIMITS.decksPerWorkspace).forEach((d, i) => {
        const hasT = d.template !== undefined, hasW = d.widgets !== undefined;
        if (hasT === hasW) add(k, `.${field}[${i}]`, { message: hasT ? `A ${label} has both a \`template\` and \`widgets\`.` : `A ${label} has neither a \`template\` nor \`widgets\`.`, fix: "Give exactly one: a template name, or a list of widgets." });
        const offered = new Set<string>();
        list(d.widgets, LIMITS.widgetsPerDashboard).forEach((x, j) => {
          const wat = `.${field}[${i}].widgets[${j}]`;
          if ((x.metric === undefined) === (x.metrics === undefined)) add(k, wat, { message: x.metric === undefined ? `A widget of the ${label} “${s80(d.name)}” names no Metric.` : "A widget has both `metric` and `metrics`.", fix: "Give exactly one: `metric` for one Metric, `metrics` for a list." });
          const names = [...(typeof x.metric === "string" ? [[x.metric, `${wat}.metric`] as const] : []), ...strings(x.metrics).map((n, q) => [n, `${wat}.metrics[${q}]`] as const)];
          for (const [name, where] of names) {
            if (!isOfferedRef(name)) { metricRef(name, where); continue; }
            offered.add(name);
            for (const pr of offeredProblems(name, typeof x.view === "string" ? x.view : "number", { here: String(slugs[k]), slugSet, metricIdsOf, offeredTo, accepts: w.acceptsOffers === true })) add(k, pr.on === "view" ? `${wat}.view` : where, pr.m);
          }
        });
        const cap = field === "dashboards" ? LIMITS.offeredPerDashboard : LIMITS.offeredPerDeck;
        if (offered.size > cap) add(k, `.${field}[${i}]`, { message: `The ${label} “${s80(d.name)}” draws ${offered.size} different offered Metrics.`, limit: `at most ${cap}`, fix: `Draw ${cap} or fewer offered Metrics, or split it into two ${label === "Deck" ? "Decks" : "Dashboards"}.` });
      });
    }

    // Owners and Shares
    const rolesOf = new Map(list(w.people, LIMITS.peoplePerWorkspace).map((p) => [String(p.id), String(p.role)]));
    const groupNames = new Set(list(w.groups, LIMITS.groupsPerWorkspace).map((g) => String(g.name)));
    const dashboardNames = new Set(list(w.dashboards, LIMITS.dashboardsPerWorkspace).map((d) => String(d.name)));
    const deckNames = new Set(list(w.decks, LIMITS.decksPerWorkspace).map((d) => String(d.name)));
    const personRef = (id: unknown, rest: string, what: string) => {
      if (typeof id !== "string" || peopleIds.has(id)) return;
      const dym = didYouMean(id, [...peopleIds]);
      add(k, rest, { message: `“${s80(id)}” is not one of this Workspace's people${what}.`, allowed: [...peopleIds], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a person of `people`, or add the person." });
    };
    const firstAdmin = list(w.people, LIMITS.peoplePerWorkspace).find((p) => p.role === "owner" || p.role === "admin");
    const ownerOfMetric = new Map<string, string | undefined>();
    metrics.forEach((m, i) => {
      personRef(m.owner, `.metrics[${i}].owner`, "");
      if (typeof m.owner === "string" && rolesOf.get(m.owner) === "guest") add(k, `.metrics[${i}].owner`, { message: `“${s80(m.owner)}” is a Guest, and a Guest owns nothing.`, fix: "Name an Owner, Admin or Member." });
      if (typeof m.id === "string") ownerOfMetric.set(m.id, typeof m.owner === "string" ? m.owner : typeof firstAdmin?.id === "string" ? firstAdmin.id : undefined);
    });
    // Channels, submitters, targets, tags, names and Totals (spec 0098, widening A).
    list(w.people, LIMITS.peoplePerWorkspace).forEach((p, i) => {
      const at = `.people[${i}]`;
      const mix = list(p.mix, LIMITS.mix);
      const total = mix.reduce((n, x) => n + (typeof x.percent === "number" ? x.percent : 0), 0);
      if (mix.length && total !== 100) add(k, `${at}.mix`, { message: `The mix adds up to ${total} percent, not 100.`, fix: "Change the percents so they add up to 100." });
    });
    metrics.forEach((m, i) => {
      const at = `.metrics[${i}]`;
      list(m.points, LIMITS.points).forEach((pt, j) => {
        personRef(pt.enteredBy, `${at}.points[${j}].enteredBy`, "");
        if (typeof pt.enteredBy === "string" && pt.enteredBy === (typeof pt.submittedBy === "string" ? pt.submittedBy : m.submittedBy)) add(k, `${at}.points[${j}].enteredBy`, { message: "A value was entered by the person who submitted it.", fix: "Name someone else as `enteredBy`, or remove it." });
        if (typeof pt.at === "number" && typeof m.values !== "undefined" && Array.isArray(m.values) && pt.at >= m.values.length) add(k, `${at}.points[${j}].at`, { message: `Position ${pt.at} is past the last of the Metric's ${m.values.length} values.`, fix: `Use a position from 0 to ${m.values.length - 1}.` });
        if (typeof pt.at === "number" && typeof m.periods === "number" && pt.at >= m.periods) add(k, `${at}.points[${j}].at`, { message: `Position ${pt.at} is past the last of the Metric's ${m.periods} periods.`, fix: `Use a position from 0 to ${m.periods - 1}.` });
      });
      personRef(m.enteredBy, `${at}.enteredBy`, "");
      if (typeof m.enteredBy === "string" && m.enteredBy === m.submittedBy) add(k, `${at}.enteredBy`, { message: "The values are entered by the person who submitted them.", fix: "Name someone else as `enteredBy`, or remove it." });
      const rows = (field: "targets" | "projections") => {
        const seen = new Set<number>();
        list(m[field], LIMITS.points).forEach((r, j) => {
          if (typeof r.at !== "number") return;
          if (seen.has(r.at)) add(k, `${at}.${field}[${j}].at`, { message: `Two ${field} are for the position ${r.at}.`, fix: "Give each period one row." });
          seen.add(r.at);
        });
      };
      rows("targets");
      rows("projections"); rangeProblem(m)?.forEach(([f, pr]) => add(k, `${at}${f}`, pr));
      for (const [field, max, length] of [["tags", LIMITS.tags, LIMITS.tagLength], ["otherNames", LIMITS.otherNames, LIMITS.otherNameLength]] as const) {
        const seen = new Set<string>();
        strings(m[field]).slice(0, max).forEach((t, j) => {
          const low = t.trim().toLowerCase();
          if (!low || t.length > length) add(k, `${at}.${field}[${j}]`, { message: `A ${field === "tags" ? "tag" : "name"} is empty or longer than ${length} characters.`, fix: "Use a short word or phrase." });
          else if (seen.has(low)) add(k, `${at}.${field}[${j}]`, { message: `“${s80(t)}” is listed twice.`, fix: "List each once." });
          seen.add(low);
        });
      }
      strings(m.submitters).slice(0, LIMITS.submitters).forEach((id, j) => {
        personRef(id, `${at}.submitters[${j}]`, "");
        if (rolesOf.get(id) === "guest") add(k, `${at}.submitters[${j}]`, { message: `“${s80(id)}” is a Guest, and cannot be a submitter.`, fix: "Name an Owner, Admin or Member." });
      });
      if (Array.isArray(m.totalOf)) {
        if (m.values !== undefined || m.shape !== undefined || m.level !== undefined || m.from !== undefined || m.to !== undefined || m.formula !== undefined) add(k, `${at}.totalOf`, { message: "A Total has no values of its own, and also has `values`, `shape`, `level`, `from`, `to` or a `formula`.", fix: "Remove them, or remove `totalOf`." });
        strings(m.totalOf).slice(0, LIMITS.totalParts).forEach((id, j) => {
          if (id === m.id) add(k, `${at}.totalOf[${j}]`, { message: "A Total cannot be a part of itself.", fix: "Remove it." });
          else metricRef(id, `${at}.totalOf[${j}]`);
        });
      }
    });
    const ownerOfList = new Map<string, string | undefined>();
    for (const [field, label] of [["dashboards", "Dashboard"], ["decks", "Deck"]] as const) {
      list(w[field], field === "dashboards" ? LIMITS.dashboardsPerWorkspace : LIMITS.decksPerWorkspace).forEach((d, i) => {
        personRef(d.owner, `.${field}[${i}].owner`, "");
        if (typeof d.owner === "string" && rolesOf.get(d.owner) === "guest") add(k, `.${field}[${i}].owner`, { message: `“${s80(d.owner)}” is a Guest, and a Guest owns nothing (${label}).`, fix: "Name an Owner, Admin or Member." });
        if (typeof d.name === "string" && typeof d.owner === "string") ownerOfList.set(`${field}:${d.name}`, d.owner);
      });
    }
    const sharedTwice = new Set<string>();
    list(w.shares, LIMITS.sharesPerWorkspace).forEach((s, i) => {
      const at = `.shares[${i}]`;
      const things = (["metric", "dashboard", "deck"] as const).filter((f) => s[f] !== undefined);
      const whos = (["person", "group"] as const).filter((f) => s[f] !== undefined);
      if (things.length !== 1) add(k, at, { message: things.length === 0 ? "A Share names nothing to share." : "A Share names more than one thing.", allowed: ["metric", "dashboard", "deck"], fix: "Give exactly one of `metric` (a Metric id), `dashboard` or `deck` (a name)." });
      if (whos.length !== 1) add(k, at, { message: whos.length === 0 ? "A Share names nobody to share with." : "A Share names both a person and a Group.", allowed: ["person", "group"], fix: "Give exactly one of `person` (a person's id) or `group` (a Group's name)." });
      if (typeof s.metric === "string") metricRef(s.metric, `${at}.metric`);
      if (typeof s.dashboard === "string" && !dashboardNames.has(s.dashboard)) { const dym = didYouMean(s.dashboard, [...dashboardNames]); add(k, `${at}.dashboard`, { message: `“${s80(s.dashboard)}” is not a Dashboard of this Workspace.`, allowed: [...dashboardNames], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Dashboard of `dashboards` as written there." }); }
      if (typeof s.deck === "string" && !deckNames.has(s.deck)) { const dym = didYouMean(s.deck, [...deckNames]); add(k, `${at}.deck`, { message: `“${s80(s.deck)}” is not a Deck of this Workspace.`, allowed: [...deckNames], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Deck of `decks` as written there." }); }
      personRef(s.person, `${at}.person`, "");
      if (typeof s.group === "string" && !groupNames.has(s.group)) { const dym = didYouMean(s.group, [...groupNames]); add(k, `${at}.group`, { message: `“${s80(s.group)}” is not a Group of this Workspace.`, allowed: [...groupNames], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Group of `groups`, or add the Group." }); }
      // A Share to the owner: they own it, so it would change nothing.
      const owner = typeof s.metric === "string" ? ownerOfMetric.get(s.metric) : typeof s.dashboard === "string" ? ownerOfList.get(`dashboards:${s.dashboard}`) : typeof s.deck === "string" ? ownerOfList.get(`decks:${s.deck}`) : undefined;
      if (typeof s.person === "string" && owner === s.person) add(k, `${at}.person`, { message: `“${s80(s.person)}” owns this already; a Share to the owner changes nothing.`, fix: "Remove the Share, or give the thing another owner." });
      const key = JSON.stringify([s.metric ?? null, s.dashboard ?? null, s.deck ?? null, s.person ?? null, s.group ?? null]);
      if (sharedTwice.has(key)) add(k, at, { message: "The same thing is shared with the same person or Group twice.", fix: "List each Share once; `role` says viewer or editor." });
      sharedTwice.add(key);
    });

    // Offers
    if (w.offers !== undefined && list(w.offers, LIMITS.offersPerWorkspace).length > 0 && w.acceptsOffers === undefined) { /* the offering Workspace need not accept */ }
    list(w.offers, LIMITS.offersPerWorkspace).forEach((o, i) => {
      strings(o.metrics).forEach((m, j) => metricRef(m, `.offers[${i}].metrics[${j}]`));
      strings(o.to).forEach((to, j) => {
        const target = workspaces.find((x) => x.slug === to);
        if (to === slugs[k]) add(k, `.offers[${i}].to[${j}]`, { message: "A Workspace offers a Metric to itself.", fix: "Offer to another Workspace of the Organisation." });
        else if (!target) { const dym = didYouMean(to, [...slugSet]); add(k, `.offers[${i}].to[${j}]`, { message: `“${s80(to)}” is not a Workspace of this file.`, allowed: [...slugSet].slice(0, 60), ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name the slug of a Workspace of this file." }); }
        else if (target.acceptsOffers !== true) add(k, `.offers[${i}].to[${j}]`, { message: `The Workspace “${s80(to)}” does not accept Offers.`, fix: `Set \`acceptsOffers\` to true on “${s80(to)}”, or offer elsewhere.` });
      });
    });

    // Connectors
    const kinds = new Set<string>();
    list(w.connectors, LIMITS.connectorsPerWorkspace).forEach((c, i) => {
      const kind = typeof c.kind === "string" ? c.kind : undefined;
      if (kind && kinds.has(kind)) add(k, `.connectors[${i}].kind`, { message: `The Workspace lists “${s80(kind)}” twice.`, fix: "List each kind once." });
      if (kind) kinds.add(kind);
      strings(c.metrics).forEach((m, j) => metricRef(m, `.connectors[${i}].metrics[${j}]`));
      if (c.program !== undefined && kind !== "crm-feed") add(k, `.connectors[${i}].program`, { message: "`program` belongs to a crm-feed.", fix: "Remove it, or make the kind crm-feed." });
    });

    // Packs: only those that come with Ziffr (free, without code). A paid Pack or one from the Marketplace is not installed by a file.
    const packSeen = new Set<string>();
    list(w.packs, LIMITS.packsPerWorkspace).forEach((p, i) => {
      const id = typeof p.pack === "string" ? p.pack : undefined;
      if (id === undefined) return;
      if (!PACK_IDS.includes(id)) {
        const dym = didYouMean(id, PACK_IDS);
        add(k, `.packs[${i}].pack`, { message: `“${s80(id)}” is not a Pack that comes with Ziffr.${id.includes("/") && !id.startsWith("ziffr/") ? " A paid Pack or one from the Marketplace is never installed by a file." : ""}`, allowed: PACK_IDS.slice(0, 60), ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name one of the Packs that come with Ziffr." });
      } else if (packSeen.has(id)) add(k, `.packs[${i}].pack`, { message: `The Workspace lists “${s80(id)}” twice.`, fix: "List each Pack once." });
      packSeen.add(id);
    });

    // Feeds: configured, never with a key; each Metric is named by its id and a Metric has one Feed.
    const feedNames = new Set<string>(), feedMetrics = new Set<string>();
    list(w.feeds, LIMITS.feedsPerWorkspace).forEach((f, i) => {
      const fname = typeof f.name === "string" ? f.name : undefined;
      if (fname !== undefined && feedNames.has(fname)) add(k, `.feeds[${i}].name`, { message: `The Workspace lists the Feed “${s80(fname)}” twice.`, fix: "Give each Feed its own name." });
      if (fname !== undefined) feedNames.add(fname);
      strings(f.metrics).forEach((m, j) => {
        metricRef(m, `.feeds[${i}].metrics[${j}]`);
        if (feedMetrics.has(m)) add(k, `.feeds[${i}].metrics[${j}]`, { message: `The Metric “${s80(m)}” is named by two Feeds.`, fix: "Let one Feed bring each Metric." });
        feedMetrics.add(m);
      });
    });

    // Workflows, Stand-ins, Alerts and history (spec 0098, widening B): all records and intent, nothing is sent.
    const workflowIds = new Set<string>();
    const noGuest = (id: unknown, rest: string, what: string) => {
      personRef(id, rest, "");
      if (typeof id === "string" && rolesOf.get(id) === "guest") add(k, rest, { message: `“${s80(id)}” is a Guest, and cannot be ${what}.`, fix: "Name an Owner, Admin or Member." });
    };
    list(w.workflows, LIMITS.workflowsPerWorkspace).forEach((wf, i) => {
      const at = `.workflows[${i}]`;
      if (typeof wf.id === "string") {
        if (workflowIds.has(wf.id)) add(k, `${at}.id`, { message: `Two Workflows have the id “${s80(wf.id)}”.`, fix: "Give each Workflow its own id." });
        workflowIds.add(wf.id);
      }
      const hasT = wf.template !== undefined, hasS = wf.steps !== undefined;
      if (hasT === hasS) add(k, at, { message: hasT ? "A Workflow has both a `template` and `steps`." : "A Workflow has neither a `template` nor `steps`.", fix: "Give exactly one: a template name, or a list of steps." });
      if (hasS && wf.approvers !== undefined) add(k, `${at}.approvers`, { message: "`approvers` belongs to a template; with `steps` each approve step names its own.", fix: "Move them into the approve step, or use a template." });
      if (wf.template === "reminders" && wf.approvers !== undefined) add(k, `${at}.approvers`, { message: "The template “reminders” approves nothing, so it has no Approvers.", fix: "Remove `approvers`, or use the template “approval”." });
      const approverLists: Array<[unknown, string]> = [[wf.approvers, `${at}.approvers`]];
      let publishes = 0, approves = 0;
      list(wf.steps, LIMITS.workflowSteps).forEach((st, j) => {
        if (st.type === "approve") { approves++; approverLists.push([st.approvers, `${at}.steps[${j}].approvers`]); }
        if (st.type === "publish") publishes++;
      });
      if (hasS && publishes > 1) add(k, `${at}.steps`, { message: "A Workflow has more than one publish step.", fix: "Keep one, as the last step." });
      if (hasS && approves > 1) add(k, `${at}.steps`, { message: "A Workflow has more than one approve step.", fix: "Keep one; it may name up to 3 Approvers." });
      for (const [people, rest] of approverLists) {
        const seen = new Set<string>();
        strings(people).slice(0, LIMITS.approvers).forEach((id, j) => {
          noGuest(id, `${rest}[${j}]`, "an Approver");
          if (seen.has(id)) add(k, `${rest}[${j}]`, { message: `“${s80(id)}” is listed twice.`, fix: "List each Approver once." });
          seen.add(id);
        });
      }
    });
    metrics.forEach((m, i) => {
      if (typeof m.workflow === "string" && !workflowIds.has(m.workflow)) {
        const dym = didYouMean(m.workflow, [...workflowIds]);
        add(k, `.metrics[${i}].workflow`, { message: `“${s80(m.workflow)}” is not a Workflow of this Workspace.`, allowed: [...workflowIds], ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name the id of a Workflow in `workflows`." });
      }
    });
    const submittersOf = new Map(metrics.map((m) => [String(m.id), new Set(strings(m.submitters))]));
    const standSeen = new Set<string>();
    list(w.standIns, LIMITS.standInsPerWorkspace).forEach((s, i) => {
      const at = `.standIns[${i}]`;
      metricRef(s.metric, `${at}.metric`);
      noGuest(s.submitter, `${at}.submitter`, "away or covered");
      noGuest(s.standIn, `${at}.standIn`, "a Stand-in");
      if (s.submitter === s.standIn) add(k, `${at}.standIn`, { message: "A person cannot cover for themselves.", fix: "Name someone else." });
      const subs = typeof s.metric === "string" ? submittersOf.get(s.metric) : undefined;
      if (subs && typeof s.submitter === "string" && !subs.has(s.submitter)) add(k, `${at}.submitter`, { message: `“${s80(s.submitter)}” is not a submitter of that Metric.`, allowed: [...subs], fix: "Name one of the Metric's `submitters`, or add the person there." });
      if (typeof s.awayFromDay === "number" && typeof s.awayToDay === "number" && s.awayToDay < s.awayFromDay) add(k, `${at}.awayToDay`, { message: "The absence ends before it starts.", fix: "Make `awayToDay` the same as or later than `awayFromDay`." });
      const key = `${String(s.metric)}|${String(s.submitter)}`;
      if (standSeen.has(key)) add(k, at, { message: "That person already has a Stand-in on that Metric.", fix: "A Metric has one Stand-in per submitter." });
      standSeen.add(key);
    });
    list(w.alerts, LIMITS.alertsPerWorkspace).forEach((a, i) => {
      const at = `.alerts[${i}]`;
      metricRef(a.metric, `${at}.metric`);
      noGuest(a.by, `${at}.by`, "told by an Alert");
      const level = a.kind === "at_or_above" || a.kind === "below";
      const sharey = a.kind === "share_of_target" || a.kind === "changed_more";
      if (level && typeof a.value !== "number") add(k, `${at}.value`, { message: `The Alert “${s80(String(a.kind))}” needs a \`value\`.`, fix: "Give the level." });
      if (sharey && typeof a.share !== "number") add(k, `${at}.share`, { message: `The Alert “${s80(String(a.kind))}” needs a \`share\` in percent.`, fix: "Give the share." });
      if (a.kind === "missing_after_due" && typeof a.metric === "string" && !metrics.some((m) => m.id === a.metric && typeof m.workflow === "string")) add(k, `${at}.metric`, { message: "A missing_after_due Alert needs a Metric that runs through a Workflow (it has the Due Date).", fix: "Give the Metric a `workflow`." });
      if (!level && a.value !== undefined) add(k, `${at}.value`, { message: "`value` belongs to at_or_above and below.", fix: "Remove it." });
      if (!sharey && a.share !== undefined) add(k, `${at}.share`, { message: "`share` belongs to share_of_target and changed_more.", fix: "Remove it." });
    });
    const h = w.history && typeof w.history === "object" ? (w.history as Record<string, unknown>) : {};
    const periodsOf = new Map(metrics.map((m) => [String(m.id), typeof m.periods === "number" ? m.periods : Array.isArray(m.values) ? m.values.length : undefined]));
    const inPeriods = (metric: unknown, ago: unknown, rest: string) => {
      metricRef(metric, `${rest}.metric`);
      const n = typeof metric === "string" ? periodsOf.get(metric) : undefined;
      if (typeof ago === "number" && n !== undefined && ago >= n) add(k, `${rest}.periodsAgo`, { message: `The Metric has ${n} periods; ${ago} periods ago is before its first.`, fix: `Use 0 to ${n - 1}.` });
    };
    let historyItems = 0;
    list(h.prompts, LIMITS.historyItems).forEach((p, i) => {
      const at = `.history.prompts[${i}]`;
      historyItems++;
      inPeriods(p.metric, p.periodsAgo, at);
      noGuest(p.person, `${at}.person`, "asked");
      if (p.answeredAfterDays === undefined && p.source !== undefined) add(k, `${at}.source`, { message: "A Prompt that was not answered has no channel it was answered by.", fix: "Remove `source`, or add `answeredAfterDays`." });
    });
    list(h.approvals, LIMITS.historyItems).forEach((a, i) => {
      const at = `.history.approvals[${i}]`;
      historyItems++;
      inPeriods(a.metric, a.periodsAgo, at);
      noGuest(a.approver, `${at}.approver`, "an Approver");
      const owner = typeof a.metric === "string" ? ownerOfMetric.get(a.metric) : undefined;
      if (owner && owner === a.approver) add(k, `${at}.approver`, { message: "The Metric's Owner would approve their own value.", fix: "Name another Approver." });
      if (a.outcome === "sent-back" && a.comment === undefined) add(k, `${at}.comment`, { message: "A sent-back value has no reason.", fix: "Add a `comment` saying why." });
      if (a.outcome === "waiting" && a.decidedAfterDays !== undefined) add(k, `${at}.decidedAfterDays`, { message: "A waiting Approval is not decided yet.", fix: "Remove `decidedAfterDays`." });
    });
    list(h.threads, LIMITS.historyItems).forEach((t, i) => {
      const at = `.history.threads[${i}]`;
      historyItems++;
      inPeriods(t.metric, t.periodsAgo, at);
      noGuest(t.by, `${at}.by`, "asking");
      personRef(t.to, `${at}.to`, "");
      if (t.by === t.to) add(k, `${at}.to`, { message: "A thread is for someone else.", fix: "Name another person." });
      if (t.kind !== "todo" && t.dueInDays !== undefined) add(k, `${at}.dueInDays`, { message: "Only a To-do has a Due Date.", fix: "Remove it, or set `kind` to todo." });
      list(t.replies, LIMITS.historyReplies).forEach((r, j) => personRef(r.by, `${at}.replies[${j}].by`, ""));
    });
    if (historyItems > LIMITS.historyItems) add(k, ".history", { message: `The history has ${historyItems} items; at most ${LIMITS.historyItems} are allowed.`, limit: `at most ${LIMITS.historyItems}`, fix: "List fewer." });
  });
  if (totalMetrics > LIMITS.totalMetrics) out.push({ path: "workspaces", message: `The file makes ${totalMetrics} Metrics in all; at most ${LIMITS.totalMetrics} are allowed.`, limit: `at most ${LIMITS.totalMetrics}`, fix: "Use fewer Workspaces or fewer Metrics each." });
}

/** Counts every Share of each Workspace, the written ones and the default ones, and refuses a Workspace over the limit: the
 * default shares each Metric with every person, so two lists of 200 make 40 000 rows the Runner would write. */
function tooManyShares(file: ExpandedShowcase, origins: Origin[], out: Mistake[]): void {
  file.workspaces.forEach((w, k) => {
    const n = resolveShares(w).length;
    if (n <= LIMITS.sharesPerWorkspace) return;
    const o = origins[k];
    const at = o && o.item !== undefined ? `workspaces[${o.source}].workspace` : `workspaces[${o?.source ?? k}]`;
    out.push({ path: at, message: `The Workspace “${s80(w.slug)}” would have ${n} Shares${w.shares === undefined ? " (the default shares every Metric with every person but its owner)" : ""}; at most ${LIMITS.sharesPerWorkspace} are allowed.`, limit: `at most ${LIMITS.sharesPerWorkspace} Shares`, fix: "Use fewer people or Metrics, or write `shares` yourself and list only the ones you want (`shares: []` shares nothing)." });
  });
}

/** The interview's proposal against the Metrics: each reference number once, and a Metric's `proposed` must be one of them. */
function proposalMistakes(file: ExpandedShowcase, origins: Origin[], out: Mistake[]): void {
  const numbers = new Set<number>();
  file.proposal?.kpis.forEach((p, i) => {
    if (numbers.has(p.n)) out.push({ path: `proposal.kpis[${i}].n`, message: `Two proposed numbers have the reference number ${p.n}.`, fix: "Give each its own number." });
    numbers.add(p.n);
  });
  file.workspaces.forEach((w, k) => {
    const o = origins[k];
    const at = o && o.item !== undefined ? `workspaces[${o.source}].workspace` : `workspaces[${o?.source ?? k}]`;
    w.metrics?.forEach((m, i) => {
      if (m.proposed !== undefined && !numbers.has(m.proposed)) out.push({ path: `${at}.metrics[${i}].proposed`, message: `No key number of \`proposal\` has the reference number ${m.proposed}.`, fix: "Add it to `proposal.kpis`, or remove `proposed` (the person added this Metric)." });
    });
  });
}

/** The Metric fields a Metric calculated from offered numbers cannot hold: it takes no values, no people and no Workflow, and the Runner does not build targets, tags or Other Names on it yet. */
const CALCULATED_NOT_HELD = ["values", "shape", "level", "from", "to", "periods", "seed", "source", "submittedBy", "enteredBy", "late", "points", "targets", "projections", "tags", "otherNames", "totalOf", "submitters", "workflow", "allowedMin", "allowedMax"] as const;

/** What the file's Workspaces say about calculated Metrics (spec 0104 decision 13): which Metrics an Offer lets the receiver calculate from (`allowCalculations` is on, and off when not said), which Metrics are calculated, and a Metric's period. */
function calculatedFacts(workspaces: Record<string, unknown>[], list: (v: unknown, max?: number) => Record<string, unknown>[]) {
  const calcAllowedTo = (from: string, to: string): Set<string> => new Set(list(workspaces.find((x) => x.slug === from)?.offers, LIMITS.offersPerWorkspace).filter((o) => o.allowCalculations === true && strings(o.to).includes(to)).flatMap((o) => strings(o.metrics)));
  const calculatedIn = (ws: string, id: string): boolean => list(workspaces.find((x) => x.slug === ws)?.metrics, LIMITS.metricsPerWorkspace).some((m) => m.id === id && isCalculatedOverOffered({ key: str(m.key), formula: str(m.formula) }));
  const periodOfIn = (ws: string, id: string): string | undefined => { const m = list(workspaces.find((x) => x.slug === ws)?.metrics, LIMITS.metricsPerWorkspace).find((x) => x.id === id); return m === undefined ? undefined : m.key !== undefined ? undefined : str(m.period) ?? "month"; };
  return { calcAllowedTo, calculatedIn, periodOfIn };
}

/** The mistakes of an allowed range (spec 0107): the lowest above the highest, and a number the file itself states for the Metric that lies outside it.
 * Covers the plain numbers the file states: `values`, the `value` of a point, `level`, `from` and `to`. A shape's own swing (noise, season) is generated
 * and not checked here; the import counts what it lets through as values outside the range. The size and the type are the schema's. */
function rangeProblem(m: Record<string, unknown>): [string, Omit<Mistake, "path">][] | undefined {
  const lo = typeof m.allowedMin === "number" ? m.allowedMin : undefined, hi = typeof m.allowedMax === "number" ? m.allowedMax : undefined;
  if (lo !== undefined && hi !== undefined && lo > hi) return [[".allowedMin", { message: "The lowest allowed is above the highest allowed.", fix: "Swap them, or change one." }]];
  if (lo === undefined && hi === undefined) return undefined;
  const out: [string, Omit<Mistake, "path">][] = [];
  const name = s80(str(m.name) ?? str(m.id) ?? "this Metric");
  const stated: [string, unknown][] = [
    ...(Array.isArray(m.values) ? m.values.map((v, i): [string, unknown] => [`.values[${i}]`, v]) : []),
    ...(Array.isArray(m.points) ? m.points.map((p, i): [string, unknown] => [`.points[${i}].value`, (p as { value?: unknown } | null)?.value]) : []),
    [".level", m.level], [".from", m.from], [".to", m.to],
  ];
  for (const [path, v] of stated) {
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if ((lo !== undefined && v < lo) || (hi !== undefined && v > hi)) {
      out.push([path, { message: `“${name}” states the value ${v}, which is outside its allowed range (${lo !== undefined && hi !== undefined ? `${lo} to ${hi}` : lo !== undefined ? `at least ${lo}` : `at most ${hi}`}).`, fix: "Change the value, or widen the allowed range." }]);
      if (out.length >= 5) break;
    }
  }
  return out.length ? out : undefined;
}

/** The ids of the Metrics that are calculated from offered numbers. */
const calculatedIds = (metrics: Record<string, unknown>[]): Set<string> => new Set(metrics.filter((m) => isCalculatedOverOffered({ key: str(m.key), formula: str(m.formula) })).map((m) => String(m.id)));

/** The mistakes of the Metrics of one Workspace that are calculated from offered numbers: how many there are, then each one; each with its path inside the Workspace. */
function calculatedWorkspaceProblems(metrics: Record<string, unknown>[], calcIds: Set<string>, env: Parameters<typeof calculatedMetricProblems>[1]): [string, Omit<Mistake, "path">][] {
  const out: [string, Omit<Mistake, "path">][] = [];
  if (calcIds.size > LIMITS.calculatedPerWorkspace) out.push([".metrics", { message: `This Workspace holds ${calcIds.size} Metrics calculated from offered numbers.`, limit: `at most ${LIMITS.calculatedPerWorkspace}`, fix: "Keep fewer." }]);
  metrics.forEach((m, i) => { if (calcIds.has(String(m.id))) for (const [suffix, pr] of calculatedMetricProblems(m, env)) out.push([`.metrics[${i}]${suffix}`, pr]); });
  return out;
}

/** The mistake of naming a Metric calculated from offered numbers where it may not be: offered on (a chain), under an Alert, or anywhere else a file cannot place it. */
function calculatedMention(id: string, rest: string): Omit<Mistake, "path"> {
  const offered = /\.offers\[/.test(rest), alert = /\.alerts\[/.test(rest);
  const where = offered ? "A Metric calculated from offered numbers cannot be offered on: an offered number is never more than one step from its source (spec 0104 decision 3)."
    : alert ? "An Alert on a Metric calculated from offered numbers is not allowed: the Offer it rests on can end between two values (spec 0104 decision 5)."
    : "A Metric calculated from offered numbers is not drawn, shared, filled in or connected by a file yet: the Runner builds it on its own, after the Offers.";
  return { message: `“${s80(id)}” is calculated from offered numbers. ${where}`, fix: offered ? "Offer a Metric of the Workspace itself, not one calculated from offered numbers." : alert ? "Put the Alert on a Metric that is not calculated from offered numbers." : "Remove this reference." };
}

/** The mistakes of one Metric calculated from offered numbers: how many it reads, each offered input, and the fields it may not hold; each with the path inside the Metric. */
function calculatedMetricProblems(m: Record<string, unknown>, env: Omit<Parameters<typeof calculatedInputProblems>[2], "accepts" | "period"> & { slug: string; accepts: boolean }): [string, Omit<Mistake, "path">][] {
  const out: [string, Omit<Mistake, "path">][] = [];
  const refs = formulaOfferedRefs(str(m.formula));
  if (refs.length > LIMITS.offeredInputsPerCalculated) out.push([".formula", { message: `The formula reads ${refs.length} different offered numbers.`, limit: `at most ${LIMITS.offeredInputsPerCalculated}`, fix: "Read fewer offered numbers." }]);
  for (const ref of refs.slice(0, LIMITS.offeredInputsPerCalculated + 1)) for (const pr of calculatedInputProblems(ref, env.slug, { ...env, period: str(m.period) })) out.push([".formula", pr]);
  for (const f of CALCULATED_NOT_HELD) if (m[f] !== undefined) out.push([`.${f}`, { message: `A Metric calculated from offered numbers takes no \`${f}\` of its own: Ziffr works its numbers out from the numbers offered.`, fix: `Remove \`${f}\`.` }]);
  return out;
}

/** What is wrong with one offered number a calculated Metric reads (spec 0104 decision 13), each as a plain sentence with the way out. */
function calculatedInputProblems(ref: string, here: string, env: { slugSet: Set<string>; metricIdsOf: Map<string, Set<string>>; offeredTo: (from: string, to: string) => Set<string>; calcAllowedTo: (from: string, to: string) => Set<string>; calculatedIn: (ws: string, id: string) => boolean; accepts: boolean; period: string | undefined; periodOfIn: (ws: string, id: string) => string | undefined }): Omit<Mistake, "path">[] {
  const slash = ref.indexOf("/"), from = ref.slice(0, slash), key = ref.slice(slash + 1);
  if (from === here) return [{ message: `“${s80(ref)}” names a Metric of this Workspace as if it were offered.`, fix: `Write {${s80(key)}} for a Metric of this Workspace.` }];
  if (!env.slugSet.has(from)) { const dym = didYouMean(from, [...env.slugSet]); return [{ message: `“${s80(from)}” in the offered number “${s80(ref)}” is not a Workspace of this file.`, allowed: [...env.slugSet].slice(0, 60), ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Workspace slug of the file." }]; }
  if (!env.accepts) return [{ message: `This Workspace does not accept Offers, so it cannot calculate from “${s80(ref)}”.`, fix: "Set `acceptsOffers` to true on this Workspace." }];
  if (!env.offeredTo(from, here).has(key)) return [{ message: `The Workspace “${s80(from)}” does not offer the Metric “${s80(key)}” to this Workspace.`, fix: `Add “${s80(key)}” to an entry of ${s80(from)}'s \`offers\` whose \`to\` names “${s80(here)}”.` }];
  if (env.calculatedIn(from, key)) return [{ message: `“${s80(ref)}” is itself calculated from offered numbers, and an offered number is never more than one step from its source (spec 0104 decision 3).`, fix: "Calculate from a Metric that its Workspace holds numbers for." }];
  if (!env.calcAllowedTo(from, here).has(key)) return [{ message: `The Offer of “${s80(key)}” from “${s80(from)}” to this Workspace does not allow calculations, so “${s80(ref)}” cannot be read in a formula.`, fix: `Set \`allowCalculations\` to true on that entry of ${s80(from)}'s \`offers\`, or draw the number in a widget instead.` }];
  const sp = env.periodOfIn(from, key);
  if (env.period !== undefined && sp !== undefined && env.period !== sp) return [{ message: `A Metric calculated from offered numbers is counted by the same period as its inputs: “${s80(ref)}” is counted by ${s80(sp)}, this Metric by ${s80(env.period)}.`, allowed: [sp], fix: `Set \`period\` to ${s80(sp)}, or leave it out.` }];
  return [];
}

/** What is wrong with one offered reference of a widget (spec 0100 decision 17), each on the name or on the widget's view. */
function offeredProblems(name: string, view: string, env: { here: string; slugSet: Set<string>; metricIdsOf: Map<string, Set<string>>; offeredTo: (from: string, to: string) => Set<string>; accepts: boolean }): { on: "name" | "view"; m: Omit<Mistake, "path"> }[] {
  const [from = "", key = ""] = name.split("/");
  if (from === env.here) return [{ on: "name", m: { message: `“${s80(name)}” names this Workspace itself.`, fix: `Use the Metric id “${s80(key)}” without the Workspace slug.` } }];
  if (!env.slugSet.has(from)) { const dym = didYouMean(from, [...env.slugSet]); return [{ on: "name", m: { message: `“${s80(from)}” in the offered reference “${s80(name)}” is not a Workspace of this file.`, allowed: [...env.slugSet].slice(0, 60), ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(dym)}”.` : "Name a Workspace slug of the file." } }]; }
  const theirs = env.metricIdsOf.get(from) ?? new Set<string>();
  if (!theirs.has(key)) { const dym = didYouMean(key, [...theirs]); return [{ on: "name", m: { message: `The Workspace “${s80(from)}” has no Metric “${s80(key)}”.`, allowed: [...theirs].slice(0, 60), ...(dym ? { didYouMean: dym } : {}), fix: dym ? `Change it to “${s80(from)}/${s80(dym)}”.` : "Name a Metric id of that Workspace." } }]; }
  const out: { on: "name" | "view"; m: Omit<Mistake, "path"> }[] = [];
  if (!env.accepts) out.push({ on: "name", m: { message: `This Workspace does not accept Offers, so “${s80(name)}” cannot be drawn.`, fix: "Set `acceptsOffers` to true on this Workspace." } });
  else if (!env.offeredTo(from, env.here).has(key)) out.push({ on: "name", m: { message: `The Workspace “${s80(from)}” does not offer the Metric “${s80(key)}” to this Workspace.`, fix: `Add “${s80(key)}” to an entry of ${s80(from)}'s \`offers\` whose \`to\` names “${s80(env.here)}”.` } });
  if (!(OFFERED_WIDGET_VIEWS as readonly string[]).includes(view)) out.push({ on: "view", m: { message: `The view “${s80(view)}” cannot draw an offered Metric (“${s80(name)}”).`, allowed: [...OFFERED_WIDGET_VIEWS], fix: "Choose one of these views, or use a Metric of this Workspace." } });
  return out;
}

/** A deck's or a dashboard's owner must already see every Metric it shows, or handing it over would show them a number they
 * could not see. An Owner or Admin sees everything; a Member sees what they own, are asked for, or were shared (to them or a
 * Group of theirs). One built from a Deck or Dashboard Template is judged at build time, when its Metrics are known. */
function ownersSeeTheirMetrics(file: ExpandedShowcase, origins: Origin[], out: Mistake[]): void {
  file.workspaces.forEach((w, k) => {
    const role = new Map((w.people ?? []).map((p) => [p.id, p.role]));
    const shares = resolveShares(w);
    const groups = new Map((w.groups ?? []).map((g) => [g.name, new Set(g.members)]));
    const owned = [
      ...(w.decks ?? []).map((d, i) => ({ d, what: "deck" as const, list: "decks", i })),
      ...(w.dashboards ?? []).map((d, i) => ({ d, what: "dashboard" as const, list: "dashboards", i })),
    ];
    for (const { d, what, list, i } of owned) {
      if (d.owner === undefined || role.get(d.owner) === "owner" || role.get(d.owner) === "admin") continue;
      if (d.template !== undefined && d.widgets === undefined) continue;
      const shown = d.widgets ? d.widgets.flatMap((x) => widgetMetricNames(x).filter((n) => !isOfferedRef(n))) : w.metrics.slice(0, what === "deck" ? 8 : 6).map((m) => m.id);
      for (const id of new Set(shown)) {
        const m = w.metrics.find((x) => x.id === id);
        if (!m) continue;
        const sees = (m.owner ?? defaultOwner(w)) === d.owner || (m.submitters ?? []).includes(d.owner)
          || shares.some((sh) => sh.of.kind === "metric" && sh.of.id === id && ((sh.with.kind === "person" && sh.with.id === d.owner) || (sh.with.kind === "group" && groups.get(sh.with.id)?.has(d.owner!))));
        if (sees) continue;
        const o = origins[k];
        const at = o && o.item !== undefined ? `workspaces[${o.source}].workspace` : `workspaces[${o?.source ?? k}]`;
        out.push({ path: `${at}.${list}[${i}].owner`, message: `${s80(d.owner)} owns the ${what} “${s80(d.name)}” but does not see the Metric “${s80(id)}” it shows.`, fix: `Give the Metric to ${s80(d.owner)}, make them a submitter, share it with them, or name another owner for the ${what}.` });
        break;
      }
    }
  });
}

/** Where a Workspace of the expanded file stands in the file as written (a loop's template when it came from a loop). */
function workspaceAt(origins: Origin[], k: number): string {
  const o = origins[k];
  return o && o.item !== undefined ? `workspaces[${o.source}].workspace` : `workspaces[${o?.source ?? k}]`;
}

/** Three slips the Runner would only meet while building (and could say little about): a made-up person's address used in more than one
 * Workspace (one address is one sign-in record, so the second Workspace cannot add it), an Alert by a person who cannot see its Metric
 * (the Alert is made as that person, and a Workspace Owner does not see members' Metrics either), and a Derived Metric made from
 * another Derived Metric (the core allows one level only). Each is told where it is and how to mend it. */
function buildRefusals(file: ExpandedShowcase, origins: Origin[], out: Mistake[]): void {
  const firstUse = new Map<string, number>();
  file.workspaces.forEach((w, k) => {
    const at = workspaceAt(origins, k);
    (w.people ?? []).forEach((p, j) => {
      const email = p.email.toLowerCase();
      const first = firstUse.get(email);
      if (first === undefined) { firstUse.set(email, k); return; }
      if (first === k) return;
      const [local, domain] = email.split("@");
      out.push({ path: `${at}.people[${j}].email`, message: `${s80(p.name)} has the address ${s80(email)}, which is also used in the Workspace “${s80(file.workspaces[first].slug)}”. One address is one made-up person, so it can be added to one Workspace only.`, fix: `Give the person a different address in each Workspace, such as ${s80(`${local}.${w.slug}@${domain}`)}.` });
    });

    const groups = new Map((w.groups ?? []).map((g) => [g.name, new Set(g.members)]));
    const shares = resolveShares(w);
    (w.alerts ?? []).forEach((a, i) => {
      const m = w.metrics.find((x) => x.id === a.metric);
      const by = a.by ?? (m ? metricOwner(w, m) : undefined);
      if (!m || by === undefined) return;
      const sees = metricOwner(w, m) === by || (m.submitters ?? []).includes(by)
        || shares.some((sh) => sh.of.kind === "metric" && sh.of.id === m.id && ((sh.with.kind === "person" && sh.with.id === by) || (sh.with.kind === "group" && groups.get(sh.with.id)?.has(by))));
      if (sees) return;
      out.push({ path: `${at}.alerts[${i}].by`, message: `Alert ${i + 1}: ${s80(by)} cannot see the Metric “${s80(m.id)}”, so cannot make an Alert on it.`, fix: `Name as \`by\` the Metric's owner, a submitter or a person it is shared with (also through a Group), or share the Metric with ${s80(by)}.` });
    });

    const derived = new Set(w.metrics.filter((m) => typeof m.formula === "string" && !m.key).map((m) => m.id));
    w.metrics.forEach((m, i) => {
      if (typeof m.formula !== "string" || m.key) return;
      const inner = [...new Set([...m.formula.matchAll(/\{([^{}]*)\}/g)].map((x) => x[1]))].filter((r) => r !== m.id && derived.has(r));
      if (inner.length > 0) out.push({ path: `${at}.metrics[${i}].formula`, message: `The formula of “${s80(m.id)}” uses {${s80(inner[0])}}, which is a Derived Metric itself. A Derived Metric is made from plain Metrics or Totals only.`, fix: `Write the formula of “${s80(m.id)}” with the Metrics {${s80(inner[0])}} is made of.` });
    });
  });
}

/** Reads a place such as `workspaces[0].metrics[2]` from a value, along own keys only; undefined when there is nothing there. */
function placeAt(root: unknown, place: string): unknown {
  // Only the built parts of the file can cover a requirement: never the brief itself, `meta` or `format`.
  if (!COVERAGE_PATH.test(place) || !/^(workspaces|themes|organisation)(\.|\[|$)/.test(place)) return undefined;
  let at = root;
  for (const m of place.matchAll(/\[(\d+)\]|([A-Za-z][A-Za-z0-9]*)/g)) {
    if (m[1] !== undefined) { if (!Array.isArray(at)) return undefined; at = at[Number(m[1])]; }
    else { if (!isObject(at) || !Object.hasOwn(at, m[2]!)) return undefined; at = at[m[2]!]; }
    if (at === undefined) return undefined;
  }
  return at;
}

/** The coverage rule (owner, 2026-12-10): what the brief states must be built, or named as a gap; what it leaves open may be guessed.
 * An uncovered requirement is a mistake; an open question never is (it only warns when it names no guess). Only a file with a `brief` is looked at. */
function briefCoverage(file: ExpandedShowcase, out: Mistake[], warn: Mistake[]): void {
  const brief = file.brief;
  if (!brief) return;
  const requirements = brief.requirements ?? [];
  const questions = brief.openQuestions ?? [];
  const lines = brief.coverage ?? [];
  const ids = new Set<string>();
  [...requirements.map((r, i) => [r.id, `brief.requirements[${i}]`] as const), ...questions.map((q, i) => [q.id, `brief.openQuestions[${i}]`] as const)].forEach(([id, path]) => {
    if (ids.has(id)) out.push({ path, message: `The number ${id} is used twice in the brief.`, fix: "Give each requirement and each open question its own number." });
    ids.add(id);
  });
  const byRef = new Map<string, number>();
  lines.forEach((c, i) => {
    if (!ids.has(c.ref)) out.push({ path: `brief.coverage[${i}].ref`, message: `The coverage map names ${c.ref}, which the brief does not have.`, fix: "Name a requirement (R1) or an open question (O1) of this brief, or remove the line." });
    if (byRef.has(c.ref)) out.push({ path: `brief.coverage[${i}].ref`, message: `${c.ref} has two lines in the coverage map.`, fix: "Keep one line for it; list every result in `results`." });
    byRef.set(c.ref, i);
    if ((c.results === undefined) === (c.gap === undefined)) out.push({ path: `brief.coverage[${i}]`, message: `The line for ${c.ref} must have \`results\` or \`gap\`, and not both.`, fix: "Name where the file builds it (`results`), or say what the format cannot express (`gap`)." });
    (c.results ?? []).forEach((place, k) => {
      if (placeAt(file, place) === undefined) out.push({ path: `brief.coverage[${i}].results[${k}]`, message: `${c.ref} points at “${s80(place)}”, and the file has nothing there.`, fix: "Point at a place the file has, such as workspaces[0].metrics[2], or name a gap." });
    });
  });
  requirements.forEach((r, i) => {
    if (!byRef.has(r.id)) out.push({ path: `brief.requirements[${i}]`, message: `${r.id} (“${s80(r.text)}”) has no result in the coverage map.`, fix: `Build it and add a line for ${r.id} with its \`results\`, or add one with a \`gap\` naming what the format cannot express. If it is not settled, make it an open question.` });
  });
  questions.forEach((q, i) => {
    if (!q.assumption) warn.push({ path: `brief.openQuestions[${i}]`, message: `${q.id} names no assumption, so the file's guess for it is not recorded.`, fix: "Add the guess the file uses meanwhile, marked as a guess." });
    else if (!byRef.has(q.id)) warn.push({ path: `brief.openQuestions[${i}]`, message: `${q.id} has no line in the coverage map.`, fix: `Add a line for ${q.id} that points at where the file uses the guess.` });
  });
}

/** A Metric that says nothing about how its numbers arrive (spec 0098 decisions 6 to 9): one warning per Workspace, never a mistake. */
function arrivalWarnings(file: ExpandedShowcase, origins: Origin[], warn: Mistake[]): void {
  file.workspaces.forEach((w, k) => {
    const stated = new Set<string>();
    for (const c of w.connectors ?? []) for (const id of c.metrics ?? []) stated.add(id);
    for (const f of w.feeds ?? []) for (const id of f.metrics) stated.add(id);
    const missing = w.metrics.filter((m) => m.source === undefined && m.formula === undefined && m.totalOf === undefined && m.submittedBy === undefined && !stated.has(m.id)).map((m) => m.id);
    if (missing.length === 0) return;
    const o = origins[k];
    const path = o && o.item !== undefined ? `workspaces[${o.source}].workspace.metrics` : `workspaces[${o?.source ?? k}].metrics`;
    const shown = missing.slice(0, 8).join(", ");
    warn.push({ path, message: `${missing.length} Metric${missing.length === 1 ? "" : "s"} of “${s80(w.name)}” (${shown}${missing.length > 8 ? ", ..." : ""}) say${missing.length === 1 ? "s" : ""} nothing about how their numbers arrive, so a web form is assumed.`, fix: "Give each a `source` (the channel), or list it in a `connectors` entry with a `schedule` or in a `feeds` entry. Calculated Metrics need nothing." });
  });
}

/** Checks the text of a `showcase.json`. Returns every mistake at once; ok when there is none. */
export function checkShowcaseText(text: string, opts: CheckOptions = {}): CheckResult {
  if (Buffer.byteLength(text) > LIMITS.fileBytes) return { ok: false, warnings: [], mistakes: [{ path: "", line: 1, message: `The file is larger than ${LIMITS.fileBytes.toLocaleString("en")} bytes.`, limit: `at most ${LIMITS.fileBytes.toLocaleString("en")} bytes`, fix: "Use a loop for repeated Workspaces and shapes instead of listing numbers." }] };
  const parsed = readJsonText(text);
  if (!parsed.ok) return { ok: false, warnings: [], mistakes: [{ path: "", line: parsed.line, message: `The file is not valid JSON: ${parsed.message}.`, fix: "Fix the JSON at that line (quotes, commas, brackets) and check again." }] };
  const result = checkShowcase(parsed.value, opts);
  const mistakes = result.mistakes.map((m) => ({ ...m, line: lineOfPath(parsed.lines, m.path) }));
  const warnings = result.warnings.map((m) => ({ ...m, line: lineOfPath(parsed.lines, m.path) }));
  return { ...result, mistakes, warnings };
}

/** Checks a Showcase File already read as a value (no lines are named). */
export function checkShowcase(value: unknown, opts: CheckOptions = {}): CheckResult {
  const mistakes: Mistake[] = [];
  if (!isObject(value)) return { ok: false, warnings: [], mistakes: [{ path: "", message: "The file must be one JSON object.", fix: 'Start it with {"format": "ziffr.showcase/1", ...}.' }] };
  secrets(value, "", mistakes);

  const expansion = expandLoops(value.workspaces);
  mistakes.push(...expansion.mistakes);
  for (const { path, issue } of expansion.loopIssues) mistakes.push(...fromIssue({ ...(issue as Issue), path }, getAt(value, path), ExpandedFileSchema));

  const parsed = ExpandedFileSchema.safeParse({ ...value, workspaces: expansion.workspaces });
  const doc = { ...value, workspaces: expansion.workspaces };
  if (!parsed.success) {
    // An issue inside an expanded Workspace is reported where the file says it, in the loop's template.
    const seen = new Set<string>();
    for (const issue of parsed.error.issues as Issue[]) {
      const [head, k, ...rest] = issue.path;
      let path = issue.path;
      let note = "";
      if (head === "workspaces" && typeof k === "number" && expansion.origins[k]) {
        const o = expansion.origins[k];
        path = o.item !== undefined ? ["workspaces", o.source, "workspace", ...rest] : ["workspaces", o.source, ...rest];
        if (o.item !== undefined) note = ` (when ${o.as} is “${o.slug}”)`;
      }
      for (const m of fromIssue(issue, getAt(doc, issue.path), ExpandedFileSchema, path)) {
        const key = `${m.path}|${m.message.replace(/“[^”]*”/g, "")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        mistakes.push({ ...m, message: m.message + note });
      }
    }
  }
  semantic(doc, expansion.origins, opts, mistakes, !parsed.success);
  if (parsed.success) tooManyShares(parsed.data, expansion.origins, mistakes);
  if (parsed.success) proposalMistakes(parsed.data, expansion.origins, mistakes);
  if (parsed.success) ownersSeeTheirMetrics(parsed.data, expansion.origins, mistakes);
  if (parsed.success) buildRefusals(parsed.data, expansion.origins, mistakes);
  const warnings: Mistake[] = [];
  if (parsed.success) { briefCoverage(parsed.data, mistakes, warnings); if (parsed.data.brief) arrivalWarnings(parsed.data, expansion.origins, warnings); }

  // The same slip found twice (by the schema and by a cross-check) is told once.
  const unique = new Map<string, Mistake>();
  for (const m of mistakes) if (!unique.has(`${m.path}|${m.message}`)) unique.set(`${m.path}|${m.message}`, m);
  const all = [...unique.values()];
  // What goes back is bounded: a hostile file may be wrong in a million places, and a list of allowed values may be long.
  const shown: Mistake[] = all.slice(0, MAX_MISTAKES_SHOWN).map((m) => (m.allowed && m.allowed.length > 60 ? { ...m, allowed: m.allowed.slice(0, 60) } : m));
  if (all.length > MAX_MISTAKES_SHOWN) shown.push({ path: "", message: `${all.length - MAX_MISTAKES_SHOWN} more mistakes are not listed.`, fix: "Fix the ones listed and check again." });
  return { ok: all.length === 0, mistakes: shown, warnings: warnings.slice(0, MAX_MISTAKES_SHOWN), ...(parsed.success ? { expanded: parsed.data } : {}) };
}
