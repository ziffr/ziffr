// Copies the repository's docs into src/content/docs for Starlight (ticket #551): the folders stay the only
// source, nothing is edited by hand. Per file it adds the title (the first "# " line), a sidebar order, and
// rewrites relative links: to another page of the site becomes a site link, to anything else in the repository
// (source, specs, JSON files) a GitHub link. The user guide's `app:` links keep their words only: the site has no app. Also writes the OpenAPI document for the API reference.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { currentRelease, releaseLine } from "./current-release.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(here, "..");
const repo = resolve(app, "../..");
const out = join(app, "src/content/docs");
const images = join(app, "src/assets/docs-images");
const GITHUB = "https://github.com/ziffr/ziffr";
const BRANCH = process.env.DOCS_REF ?? "main";
/** The newest release tag (null where the checkout has none): the pages name it, and /version.json carries it (ticket #2458). */
const release = currentRelease(repo);

/** repo path -> [section, slug, order]. Section and slug make the page's address, which the app and mails link to, so
 * it does not change when the sidebar is regrouped; the sidebar sets are listed further down (spec 0137). */
const pages = new Map();
const add = (file, section, slug, order) => pages.set(file, { section, slug, order });
const list = (dir) => readdirSync(join(repo, dir)).filter((f) => f.endsWith(".md")).sort();

list("docs/user-guide").forEach((f) => {
  const m = /^(\d+)-(.+)\.md$/.exec(f);
  if (!m) return; // README.md is the table of contents, which the sidebar replaces
  const n = Number(m[1]);
  add(`docs/user-guide/${f}`, [1, 2, 3, 4, 5].includes(n) ? "getting-started" : "user-guide", m[2], n);
});
const guides = {
  "integration-guide": ["integration", "guide"], "admin-guide": ["admin", "guide"], "marketplace-guide": ["marketplace", "guide"],
  "reading-a-takeaway": ["user-guide", "reading-a-takeaway"], methods: ["reference", "methods"], "pack-creators": ["packs-and-themes", "pack-creators"],
  "showcase-service": ["packs-and-themes", "showcase-service"], "showcase-self-hosted": ["packs-and-themes", "showcase-self-hosted"],
  "self-hosting": ["self-hosting", "self-hosting"], email: ["self-hosting", "email"], jobs: ["self-hosting", "jobs"],
  usage: ["self-hosting", "usage"],
  api: ["api", "guide"], mcp: ["mcp", "guide"], feeds: ["feeds", "guide"], "connect-any-system": ["feeds", "connect-any-system"], spreadsheets: ["feeds", "spreadsheets"], "github-feed": ["feeds", "github-feed"], zapier: ["feeds", "zapier"],
  "scheduled-exports": ["ways", "scheduled-exports"],
  webhooks: ["webhooks", "webhooks"], packs: ["packs-and-themes", "packs"], "powerpoint-to-pack": ["packs-and-themes", "powerpoint-to-pack"], "add-a-role": ["packs-and-themes", "add-a-role"], themes: ["packs-and-themes", "themes"],
  showcases: ["packs-and-themes", "showcases"], "view-designs": ["packs-and-themes", "view-designs"], "analysis-recipes": ["packs-and-themes", "analysis-recipes"],
  "answer-languages": ["packs-and-themes", "answer-languages"], "calculation-tests": ["contributing", "calculation-tests"], "test-your-pack": ["packs-and-themes", "test-your-pack"], "how-we-know-the-numbers-are-right": ["contributing", "how-we-know-the-numbers-are-right"],
  documentation: ["contributing", "documentation"], "phone-screens": ["contributing", "phone-screens"], components: ["contributing", "components"],
  "ways-in-and-out": ["ways", "ways-in-and-out"], "form-links": ["ways", "form-links"], "quick-add": ["ways", "quick-add"], "view-links": ["ways", "view-links"], "access-keys": ["ways", "access-keys"],
  "chat-apps": ["connect", "overview"], slack: ["connect", "slack"], teams: ["connect", "teams"], telegram: ["connect", "telegram"], whatsapp: ["connect", "whatsapp"],
};
Object.entries(guides).forEach(([name, [section, slug]], i) => add(`docs/guides/${name}.md`, section, slug, i));
list("docs/automations").forEach((f, i) => add(`docs/automations/${f}`, "webhooks", f === "README.md" ? "automation-templates" : `automation-${f.slice(0, -3)}`, 10 + i));
["calculations", "marketplace", "workspace-export", "organisation-export"]
  .forEach((name, i) => add(`docs/reference/${name}.md`, "reference", name, i));
[["sdk", "sdk", "index"], ["mcp", "mcp", "package"], ["feed-kit", "feeds", "feed-kit"], ["feed-sql", "feeds", "feed-sql"],
  ["feed-github", "feeds", "feed-github"], ["feed-usage", "feeds", "feed-usage"], ["pack", "packs-and-themes", "pack-package"],
  ["design-tokens", "packs-and-themes", "design-tokens"], ["stack-helper", "api", "stack-helper"]]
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

// The sidebar: one set per reader (spec 0137). Every page belongs to exactly one; the build stops when one is in none or two.
const guide = (...names) => names.map((n) => `docs/guides/${n}.md`);
const readme = (...names) => names.map((n) => `packages/${n}/README.md`);
const chapters = list("docs/user-guide").filter((f) => /^\d+-/.test(f)).map((f) => `docs/user-guide/${f}`);
const between = (from, to) => chapters.filter((f) => { const n = Number(/(\d+)-/.exec(f)[1]); return n >= from && n <= to; });
const sets = [
  { label: "Start here", items: between(1, 8) },
  { label: "User guide", items: [
    { label: "Numbers", items: between(9, 16) },
    { label: "Present and understand", items: [...between(17, 22), ...guide("reading-a-takeaway")] },
    { label: "Run your Workspace", items: between(23, 34) },
    ...between(90, 90),
  ] },
  { label: "Integration guide", items: [
    ...guide("integration-guide", "ways-in-and-out", "form-links", "quick-add", "view-links", "access-keys", "scheduled-exports"),
    { label: "Connect Slack, Teams, Telegram and WhatsApp", items: guide("chat-apps", "slack", "teams", "telegram", "whatsapp") },
    { label: "API and MCP", items: guide("api", "mcp") },
    { label: "Feeds", items: [...guide("feeds", "connect-any-system", "spreadsheets", "github-feed", "zapier"), ...readme("feed-kit", "feed-sql", "feed-github", "feed-usage")] },
    { label: "Webhooks and templates", items: [...guide("webhooks"), "docs/automations/README.md", ...list("docs/automations").filter((f) => f !== "README.md").map((f) => `docs/automations/${f}`)] },
  ] },
  { label: "Admin guide", items: guide("admin-guide") },
  { label: "Developer guide", items: [
    ...guide("test-your-pack", "packs", "pack-creators", "powerpoint-to-pack", "add-a-role", "themes", "view-designs", "analysis-recipes", "answer-languages", "showcases"),
    ...readme("pack", "stack-helper"),
  ] },
  { label: "Marketplace guide", items: guide("marketplace-guide", "showcase-service", "showcase-self-hosted") },
  { label: "Self-hosting", items: guide("self-hosting", "email", "jobs", "usage") },
  { label: "Reference", items: [
    ...readme("sdk", "mcp"), ...guide("methods", "how-we-know-the-numbers-are-right"),
    ...["calculations", "marketplace", "workspace-export", "organisation-export"].map((n) => `docs/reference/${n}.md`),
  ] },
  { label: "Brand", items: ["docs/brand/README.md", "docs/brand/colours.md", "packages/design-tokens/generated/brand/swatches.md", "packages/design-tokens/generated/brand/contrast.md",
    "docs/brand/type.md", "docs/brand/charts.md", "docs/brand/components.md", "docs/brand/voice.md", ...readme("design-tokens")] },
  { label: "Contributing", items: ["CONTRIBUTING.md", "GLOSSARY.md", "SECURITY.md", "CODE_OF_CONDUCT.md", ...guide("documentation", "phone-screens", "components", "calculation-tests")] },
];
const placed = new Set();
const sidebarItem = (item) => {
  if (typeof item !== "string") return { label: item.label, items: item.items.map(sidebarItem) };
  const p = pages.get(item);
  if (!p || placed.has(item)) throw new Error(`sidebar: ${item} ${p ? "is in two sets" : "is no page"}`);
  placed.add(item);
  return { slug: p.slug === "index" ? p.section : `${p.section}/${p.slug}` };
};
const sidebar = sets.map(sidebarItem);
const unplaced = [...pages.keys()].filter((f) => !placed.has(f));
if (unplaced.length) throw new Error(`sidebar: in no set: ${unplaced.join(", ")}`);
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
  // The marker `<!-- current-release -->` becomes the line naming the newest release; invisible on GitHub, and nothing here when no release is known.
  const lines = text.replace("<!-- current-release -->", releaseLine(release)).replace(/<!--[\s\S]*?-->\n?/g, "").split("\n").map((line) => {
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
mkdirSync(join(app, "generated"), { recursive: true });
writeFileSync(join(app, "generated/sidebar.json"), JSON.stringify(sidebar, null, 2));
// The landing page is the one file written here by hand.
writeFileSync(join(out, "index.mdx"), readFileSync(join(app, "landing.mdx"), "utf8").replace("%%current-release%%", releaseLine(release)));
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
// A small public file for a person's own script or monitoring: the newest release, its day and the link to its notes. It is
// written at build time from the release tag, and the docs of a release are built only from the newest tag (docs.yml), so
// it is current without anyone editing it. Nothing about the reader: it is a static file, with no cookie and no count.
const versionFile = join(app, "public/version.json");
rmSync(versionFile, { force: true });
if (release) writeFileSync(versionFile, `${JSON.stringify({ version: release.version, released: release.date, notes: release.notes }, null, 2)}\n`);
writeFileSync(join(app, "public/_headers"), "/schemas/*\n  Access-Control-Allow-Origin: *\n" + (release ? "/version.json\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=300\n" : ""));
execFileSync(process.execPath, [join(here, "openapi.mjs")], { stdio: "inherit" });
console.log(`docs: ${pages.size} pages synced`);
