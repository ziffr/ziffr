// Copies the repository's docs into src/content/docs for Starlight (ticket #551): the folders stay the only
// source, nothing is edited by hand. Per file it adds the title (the first "# " line), a sidebar order, and
// rewrites relative links: to another page of the site becomes a site link, to anything else in the repository
// (source, specs, JSON files) a GitHub link. The user guide's `app:` links keep their words only: the site has no app. Also writes the OpenAPI document for the API reference.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, "..");
const repo = resolve(app, "../..");
const out = join(app, "src/content/docs");
const images = join(app, "src/assets/docs-images");
const GITHUB = "https://github.com/ziffr/ziffr";
const BRANCH = process.env.DOCS_REF ?? "main";

/** repo path -> [section, slug, order]; the order is the position in its section's sidebar. */
const pages = new Map();
const add = (file, section, slug, order) => pages.set(file, { section, slug, order });
const list = (dir) => readdirSync(join(repo, dir)).filter((f) => f.endsWith(".md")).sort();

list("docs/user-guide").forEach((f) => {
  const m = /^(\d+)-(.+)\.md$/.exec(f);
  if (!m) return; // README.md is the table of contents, which the sidebar replaces
  const n = Number(m[1]);
  add(`docs/user-guide/${f}`, [1, 2, 3, 7].includes(n) ? "getting-started" : "user-guide", m[2], n);
});
const guides = {
  "self-hosting": ["self-hosting", "self-hosting"], email: ["self-hosting", "email"], jobs: ["self-hosting", "jobs"],
  usage: ["self-hosting", "usage"],
  api: ["api", "guide"], mcp: ["mcp", "guide"], feeds: ["feeds", "guide"], "connect-any-system": ["feeds", "connect-any-system"], "github-feed": ["feeds", "github-feed"],
  webhooks: ["webhooks", "webhooks"], packs: ["packs-and-themes", "packs"], "powerpoint-to-pack": ["packs-and-themes", "powerpoint-to-pack"], "add-a-role": ["packs-and-themes", "add-a-role"], themes: ["packs-and-themes", "themes"],
  showcases: ["packs-and-themes", "showcases"], "view-designs": ["packs-and-themes", "view-designs"], "analysis-recipes": ["packs-and-themes", "analysis-recipes"],
  "answer-languages": ["packs-and-themes", "answer-languages"], "calculation-tests": ["contributing", "calculation-tests"], "how-we-know-the-numbers-are-right": ["contributing", "how-we-know-the-numbers-are-right"],
  documentation: ["contributing", "documentation"], "phone-screens": ["contributing", "phone-screens"], components: ["contributing", "components"],
  "ways-in-and-out": ["ways", "ways-in-and-out"], "form-links": ["ways", "form-links"], "quick-add": ["ways", "quick-add"], "view-links": ["ways", "view-links"], "access-keys": ["ways", "access-keys"],
  "chat-apps": ["connect", "overview"], slack: ["connect", "slack"], teams: ["connect", "teams"], telegram: ["connect", "telegram"], whatsapp: ["connect", "whatsapp"],
};
Object.entries(guides).forEach(([name, [section, slug]], i) => add(`docs/guides/${name}.md`, section, slug, i));
list("docs/automations").forEach((f, i) => add(`docs/automations/${f}`, "webhooks", f === "README.md" ? "automation-templates" : `automation-${f.slice(0, -3)}`, 10 + i));
[["sdk", "sdk", "index"], ["mcp", "mcp", "package"], ["feed-kit", "feeds", "feed-kit"], ["feed-sql", "feeds", "feed-sql"],
  ["feed-github", "feeds", "feed-github"], ["feed-usage", "feeds", "feed-usage"], ["pack", "packs-and-themes", "pack-package"],
  ["design-tokens", "packs-and-themes", "design-tokens"]]
  .forEach(([pkg, section, slug], i) => add(`packages/${pkg}/README.md`, section, slug, 20 + i));
[["CONTRIBUTING.md", "contributing"], ["GLOSSARY.md", "glossary"], ["SECURITY.md", "security"], ["CODE_OF_CONDUCT.md", "code-of-conduct"]]
  .forEach(([f, slug], i) => add(f, "contributing", slug, i));
// The brand guide: written pages from docs/brand, and the two the design tokens generate (never typed by hand).
[["docs/brand/README.md", "mark-and-wordmark"], ["docs/brand/colours.md", "colours"], ["packages/design-tokens/generated/brand/swatches.md", "colour-values"],
  ["packages/design-tokens/generated/brand/contrast.md", "contrast-checks"], ["docs/brand/type.md", "type"], ["docs/brand/charts.md", "chart-palette"],
  ["docs/brand/components.md", "components"], ["docs/brand/voice.md", "voice"]]
  .forEach(([f, slug], i) => add(f, "brand", slug, i));
/** Repo files that are shown by something other than a copy: the generated API reference. */
const special = new Map([["docs/reference/api.md", "api/reference/"]]);

const pageUrl = (p) => `${p.section}/${p.slug}/`;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)$/i;
const SCHEME = /^([a-z][a-z0-9+.-]*:|#|\/\/)/i;

/** Resolves one link target found in `file` to what it should be on the site. */
function rewrite(target, file, here_) {
  if (SCHEME.test(target)) return target;
  const [path, hash] = target.split(/(?=#)/);
  const abs = resolve(repo, dirname(file), decodeURI(path));
  const rel = relative(repo, abs).split("\\").join("/");
  if (rel.startsWith("..")) return target;
  const page = pages.get(rel);
  if (page) return relativeUrl(here_, pageUrl(page)) + (hash ?? "");
  if (special.has(rel)) return relativeUrl(here_, special.get(rel)) + (hash ?? "");
  if (rel === "docs/user-guide/README.md") return relativeUrl(here_, "getting-started/what-ziffr-is/");
  if (IMAGE.test(rel) && existsSync(abs)) return `@image:${rel}`;
  if (!existsSync(abs)) return target;
  return `${GITHUB}/${statSync(abs).isDirectory() ? "tree" : "blob"}/${BRANCH}/${rel}${hash ?? ""}`;
}

/** The link from the page at site path `from` (e.g. "user-guide/metrics/") to `to`, relative so any base works. */
function relativeUrl(from, to) {
  const r = posix.relative(posix.join("/", from), posix.join("/", to));
  return (r === "" ? "." : r) + "/";
}

/** True when the "](" at `at` closes the words of a picture ("![…]"), not of a link. */
function closesPicture(line, at) {
  for (let i = at - 1, depth = 0; i >= 0; i--) {
    if (line[i] === "]") depth++;
    else if (line[i] === "[" && depth-- === 0) return line[i - 1] === "!";
  }
  return false;
}

/** Rewrites links outside code fences, then adds the title and order. */
function convert(file, page, text) {
  const here_ = pageUrl(page);
  const copied = new Set();
  let fenced = false;
  const lines = text.replace(/<!--[\s\S]*?-->\n?/g, "").split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) return line;
    // A page of the app (`[words](app:/path)`): never a link here, so no address of any Ziffr is made up.
    return line.replace(/\[((?:[^[\]])*)\]\(app:[^)\s]*\)/g, "$1").replace(/(\]\(|^\s*\[[^\]]+\]:\s*)(<[^>]+>|[^)\s]+)/g, (all, lead, raw, at) => {
      const url = rewrite(raw.replace(/^<|>$/g, ""), file, here_);
      if (url.startsWith("@image:")) {
        const img = url.slice(7);
        // A link to a picture file (not a picture shown on the page) goes to the file in the repository.
        if (lead === "](" && !closesPicture(line, at)) return `${lead}${GITHUB}/blob/${BRANCH}/${img}`;
        copied.add(img);
        return `${lead}${posix.relative(posix.join(out, page.section), posix.join(images, posix.basename(img)))}`;
      }
      return lead + url;
    });
  });
  copied.forEach((img) => { mkdirSync(images, { recursive: true }); cpSync(join(repo, img), join(images, posix.basename(img))); });
  let body = lines.join("\n").replace(/^\s+/, "");
  const h1 = /^# (.+)\n/.exec(body);
  const title = h1 ? h1[1].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").trim() : page.slug;
  if (h1) body = body.slice(h1[0].length);
  const front = `---\ntitle: ${JSON.stringify(title)}\nsidebar:\n  order: ${page.order}\n---\n\n`;
  return front + body;
}

rmSync(out, { recursive: true, force: true });
rmSync(images, { recursive: true, force: true });
for (const [file, page] of pages) {
  const dest = join(out, page.section, `${page.slug}.md`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, convert(file, page, readFileSync(join(repo, file), "utf8")));
}
// The landing page is the one file written here by hand.
cpSync(join(app, "landing.mdx"), join(out, "index.mdx"));
// The tab icon is the brand mark itself.
mkdirSync(join(app, "public"), { recursive: true });
cpSync(join(repo, "packages/design-tokens/brand/ziffr-logo.svg"), join(app, "public/favicon.svg"));
// The JSON Schemas of docs/reference are served at /schemas/<name of its $id> (a file's "$schema" line points editors
// there), copied from the generated files, never written by hand.
const schemas = join(app, "public/schemas");
rmSync(schemas, { recursive: true, force: true });
mkdirSync(schemas, { recursive: true });
for (const f of readdirSync(join(repo, "docs/reference")).filter((n) => n.endsWith(".schema.json"))) {
  const text = readFileSync(join(repo, "docs/reference", f), "utf8");
  const id = /^[a-z0-9.-]+\.json$/.exec(String(JSON.parse(text).$id ?? "").split("/").pop() ?? "")?.[0];
  if (id) writeFileSync(join(schemas, id), text);
}
// Editors in a browser may read them from any page.
writeFileSync(join(app, "public/_headers"), "/schemas/*\n  Access-Control-Allow-Origin: *\n");
execFileSync(process.execPath, [join(here, "openapi.mjs")], { stdio: "inherit" });
console.log(`docs: ${pages.size} pages synced`);
