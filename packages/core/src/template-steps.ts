// The steps of an Automation Template, written once and read three ways (GLOSSARY: Automation Template, Feed, Feed Key;
// spec 0043): the screen after a download, the email "Email me these steps" and the guide page of the template. This
// file is pure and written so that Node can run it as it is (no enums, no parameter properties): the script that writes
// the guides (`scripts/automation-templates/steps-docs.mjs`) imports it. The words themselves are in
// `docs/automations/template-steps.json`. Security: the steps hold no secret and no key, and the values put into them are
// this Installation's address, the Feed's name and the Metrics' slugs, which the caller has already checked.

/** One step. `link` names the page in Ziffr where the step is done, when there is one: today the page of the Feeds. */
export type Step = { text: string; link?: "feeds" | "check" };
/** The steps and the things to watch on the first run of one template. */
export type TemplateSteps = { steps: Step[]; watch: string[]; /** The honest line about trials against a real account (template-tried.ts), when known. */ tried?: string };
/** What fills the placeholders: this Ziffr's address, the Feed's name, the Metrics' slugs, the file's name, the name of the credential slot the file holds ("Ziffr Feed Key: <Feed name>") and the link to the Feed's Check my setup, written out in full. Never a key; `keyInFile` only says the file already holds one. */
export type StepValues = { address: string; feed: string; slugs: string[]; file: string; credential: string; checkLink: string; keyInFile?: boolean };

type SharedStep = string | { text: string; link?: "feeds" | "check" };
/** The shape of `template-steps.json`. */
export type StepsData = {
  shared: { steps: Record<string, SharedStep>; watch: Record<string, string[]> };
  templates: Record<string, { steps: string[]; watch: string[] }>;
};

/** What the guides say where the screen names a person's own address, Feed and slugs. */
export const GUIDE_VALUES: Omit<StepValues, "file"> = { address: "https://your-ziffr.example", feed: "your Feed", slugs: ["metric-slug"], credential: "Ziffr Feed Key: your Feed", checkLink: "https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id" };

/** The page of the Feeds, where a Feed Key is made and a Feed's Check my setup is opened (a fixed path on this Installation's own address). */
export const FEEDS_PATH = "/connectors/coming-in/feeds";

/** The path that opens Check my setup for one Feed. The id must look like a Feed's id (`feed-` and a uuid, as `createFeed` makes it) or this throws: it is never built from text a browser sent. */
export function feedCheckPath(feedId: string): string {
  if (!/^(feed-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(feedId))) throw new Error("Not a Feed id.");
  return `${FEEDS_PATH}?check=${String(feedId).toLowerCase()}`;
}

/** The link to a Feed's Check my setup, written out in full on this Installation's own address (the caller has checked the address and that the Feed is in the acting person's Workspace). */
export function feedCheckLink(siteUrl: string, feedId: string): string {
  // Never throws: it runs after a Feed Key may have been made, so an id of a shape not known gives the plain Feeds page.
  let path = FEEDS_PATH;
  try { path = feedCheckPath(feedId); } catch { /* the plain Feeds page */ }
  return `${siteUrl.replace(/\/+$/, "")}${path}`;
}

/** The keys of every template that has steps. */
export function stepKeys(data: StepsData): string[] {
  return Object.keys(data.templates);
}

/** Puts the values in a text. The address and the slugs stand in code marks; the Feed's name stands in quotes (the guides' "your Feed" does not). A Feed at the start of a sentence gets a capital. */
function fill(text: string, v: StepValues): string {
  const feed = (offset: number) => {
    const f = v.feed === GUIDE_VALUES.feed ? v.feed : `\u201c${v.feed}\u201d`;
    return offset === 0 ? f.charAt(0).toUpperCase() + f.slice(1) : f;
  };
  return text
    .replace(/\{address\}/g, `\`${v.address}\``)
    .replace(/\{slugs\}/g, v.slugs.map((s) => `\`${s}\``).join(", "))
    .replace(/\{file\}/g, v.file)
    .replace(/\{credential\}/g, `\`${v.credential}\``)
    .replace(/\{checkLink\}/g, v.checkLink)
    .replace(/\{feed\}/g, (_m, offset: number) => feed(offset));
}

/** One text of a list: `@name` or `@name more words` is the shared step with the more words after it. */
function resolveStep(data: StepsData, item: string, v: StepValues): Step {
  const m = /^@([A-Za-z]+)(?: ([\s\S]+))?$/.exec(item);
  if (!m) return { text: fill(item, v) };
  const shared = data.shared.steps[m[1]];
  if (shared === undefined) throw new Error(`Step "@${m[1]}" is not in the shared steps.`);
  const base = typeof shared === "string" ? { text: shared } : shared;
  return { text: fill(m[2] ? `${base.text} ${m[2]}` : base.text, v), ...(base.link ? { link: base.link } : {}) };
}

/** The steps of one template with the values filled in; null for a key that has none. */
export function stepsOf(data: StepsData, key: string, v: StepValues): TemplateSteps | null {
  const t = data.templates[key];
  if (!t) return null;
  const watch = t.watch.flatMap((w) => {
    const m = /^@([A-Za-z]+)$/.exec(w);
    if (!m) return [fill(w, v)];
    const list = data.shared.watch[m[1]];
    if (!list) throw new Error(`Watch list "@${m[1]}" is not in the shared lists.`);
    return list.map((x) => fill(x, v));
  });
  // A file that already holds its key needs no key to be made, and no credential to be filled.
  const steps = v.keyInFile ? t.steps.flatMap((s) => (s === "@feedKey" || /Feed Key after `Bearer/.test(s) ? [] : s === "@headerAuth" ? ["@keyInFile"] : [s])) : t.steps;
  return { steps: steps.map((s) => resolveStep(data, s, v)), watch };
}

/** Plain words for an email or a plain-text line: the `code` and **bold** marks taken off. */
export function plain(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
}

/** The lines the guide of a template carries between its marker lines: the steps as a numbered list, then what to watch on the first run. */
export function guideBlock(data: StepsData, key: string, file: string): string {
  const s = stepsOf(data, key, { ...GUIDE_VALUES, file });
  if (!s) throw new Error(`No steps for ${key}.`);
  return [...s.steps.map((x, i) => `${i + 1}. ${x.text}`), "", "On the first run, watch for:", "", ...s.watch.map((w) => `- ${w}`)].join("\n");
}

/** The two marker lines around the generated block of a guide. */
export const GUIDE_MARKS = {
  /** The opening marker line for one template's block. */
  start: (key: string) => `<!-- steps:start ${key} (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->`,
  end: "<!-- steps:end -->",
};
