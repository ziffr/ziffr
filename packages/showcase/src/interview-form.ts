// The Interview Form (GLOSSARY: Interview Form): the rest of a Showcase interview as one HTML file answered offline. The template is
// hand-written (skill-src/interview-form.html); the shipped copy carries the hashes its Content Security Policy needs. Filling it puts
// checked JSON into the one data block, with every `<` escaped, so no text in the data (research about a company can hold anything)
// can end the block. `showcase interview-form` is the command; it reads one JSON file and writes one HTML file, nothing else.
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const here = dirname(fileURLToPath(import.meta.url));

/** The hand-written template, with placeholders for the two hashes. */
export const FORM_SOURCE = join(here, "..", "skill-src", "interview-form.html");
/** The shipped template (the source and the build both sit one folder below the package root). */
export const FORM_FILE = join(here, "..", "skill", "showcase-file", "interview-form.html");

/** The data block of an unfilled template. */
export const EMPTY_DATA_BLOCK = '<script type="application/json" id="data">{}</script>';

const sha = (s: string) => `sha256-${createHash("sha256").update(s).digest("base64")}`;

/** The shipped template made from the source: the policy allows exactly this style and this script. */
export function formTemplate(source: string = readFileSync(FORM_SOURCE, "utf8")): string {
  const inner = (re: RegExp) => {
    const m = re.exec(source);
    if (!m) throw new Error("The form's source lacks its style or its script.");
    return m[1]!;
  };
  return source.replace("{{style-hash}}", sha(inner(/<style>([\s\S]*?)<\/style>/))).replace("{{script-hash}}", sha(inner(/<script>([\s\S]*?)<\/script>/)));
}

const short = z.string().max(300);
const long = z.string().max(2000);
const number = z.number().int().min(1).max(99);

/** What the data block holds: what is agreed, what is open, and the numbers that stay the same across rounds. */
export const formData = z.strictObject({
  company: short,
  industry: short.optional(),
  project: short.optional(),
  date: short.optional(),
  round: number,
  agreed: z.array(z.strictObject({ n: number, title: short, lines: z.array(long).max(60) })).max(40).optional(),
  open: z
    .array(
      z.strictObject({
        n: number,
        title: short,
        why: long.optional(),
        question: long.optional(),
        after: number.optional(),
        items: z.array(z.strictObject({ id: z.string().regex(/^[0-9]{1,2}\.[0-9]{1,3}$/), text: long })).max(60).optional(),
        options: z.array(short).max(8).optional(),
      }),
    )
    .max(40),
});

/** The checked content of a form. */
export type FormData = z.infer<typeof formData>;

/** What is wrong with the data of a form, one line each; none means it can be filled in. */
export function formDataMistakes(value: unknown): string[] {
  const read = formData.safeParse(value);
  if (!read.success) return read.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "the file"}: ${i.message}`);
  const mistakes: string[] = [];
  const numbers = new Set<number>();
  const ids = new Set<string>();
  for (const q of read.data.open) {
    if (numbers.has(q.n)) mistakes.push(`open: question ${q.n} appears twice.`);
    numbers.add(q.n);
    for (const item of q.items ?? []) {
      if (!item.id.startsWith(`${q.n}.`)) mistakes.push(`open: item ${item.id} of question ${q.n} must be numbered ${q.n}.1, ${q.n}.2 and so on.`);
      if (ids.has(item.id)) mistakes.push(`open: item ${item.id} appears twice.`);
      ids.add(item.id);
    }
  }
  return mistakes;
}

/** The template with the data put in its one data block. */
export function fillForm(data: FormData, template: string = readFileSync(FORM_FILE, "utf8")): string {
  // With no `<` left, the text holds neither `</script` nor `<!--`, so it cannot leave the block.
  const json = JSON.stringify(data, null, 1).replace(/</g, "\\u003c");
  if (!template.includes(EMPTY_DATA_BLOCK)) throw new Error("The form template has no empty data block.");
  return template.replace(EMPTY_DATA_BLOCK, () => `<script type="application/json" id="data">\n${json}\n</script>`);
}

const USAGE = [
  "Usage:",
  "  showcase interview-form <data.json> [--out <file.html>]   the interview's open questions as one HTML file to answer offline (--force replaces an existing file)",
  "  showcase interview-form --template                        prints the blank form",
  "data.json: { company, industry, project, date, round, agreed: [{ n, title, lines: [] }], open: [{ n, title, why, question, after, items: [{ id: \"5.1\", text }], options: [] }] }",
  "n is the topic's number (1 to 15) and never changes across rounds; leave out what a question does not need.",
];

/** The most the command reads of a data file. */
const MAX_DATA = 500_000;

/** Runs `interview-form`; `argv` is what follows the word. */
export function runInterviewForm(argv: string[], cwd: string): { out: string[]; code: number } {
  const args = [...argv];
  const flag = (f: string) => (args.includes(f) ? (args.splice(args.indexOf(f), 1), true) : false);
  const [template, force] = [flag("--template"), flag("--force")];
  const at = args.indexOf("--out");
  const out = at < 0 ? undefined : args.splice(at, 2)[1];
  if (at >= 0 && !out) return { out: USAGE, code: 2 };
  if (args.some((a) => a.startsWith("--"))) return { out: USAGE, code: 2 };
  if (template) return args.length || out ? { out: USAGE, code: 2 } : { out: [readFileSync(FORM_FILE, "utf8").replace(/\n$/, "")], code: 0 };
  const [input, ...extra] = args;
  if (!input || extra.length) return { out: USAGE, code: 2 };
  let value: unknown;
  try {
    const file = resolve(cwd, input);
    if (statSync(file).size > MAX_DATA) return { out: [`${input} is larger than ${MAX_DATA} bytes.`], code: 1 };
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { out: [`${input} could not be read as JSON.`], code: 1 };
  }
  const mistakes = formDataMistakes(value);
  if (mistakes.length) return { out: [`${input} cannot be made into a form:`, ...mistakes], code: 1 };
  const data = value as FormData;
  const target = out ?? `interview-form-round-${data.round}.html`;
  try {
    writeFileSync(resolve(cwd, target), fillForm(data), { flag: force ? "w" : "wx" });
  } catch {
    return { out: [`${target} was not written: it exists already (--force replaces it) or the folder is not there.`], code: 1 };
  }
  return { out: [`Wrote ${target}. Give it to the person: they open it in a browser, answer, and send the saved answers back.`], code: 0 };
}
